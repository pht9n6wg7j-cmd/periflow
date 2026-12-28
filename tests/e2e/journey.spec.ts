import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.SHOTS;
const shot = async (p: Page, n: string) => { if (SHOTS) { await p.waitForTimeout(150); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } };
const role = async (p: Page, id: string) => { await p.getByRole('button', { name: 'Rolle wechseln' }).click(); await p.getByTestId(`rolle-${id}`).click(); };
const btn = (p: Page, name: string | RegExp) => p.getByRole('button', { name, exact: typeof name === 'string' });
const dlg = (p: Page) => p.getByRole('dialog');
const demo = (p: Page) => p.getByRole('complementary', { name: 'Demosteuerung' });
const primary = (p: Page) => p.getByTestId('primary');
const confirmAll = async (p: Page, list: string) => { const items = p.locator(`[data-item^="${list}."]`).getByRole('button', { name: /^Bestätigen/ }); while (await items.count()) await items.first().click(); };

test.beforeEach(async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('request', (r) => { if (!/^(http:\/\/localhost:4173|data:|blob:)/.test(r.url())) errors.push(`external request ${r.url()}`); });
  (page as unknown as { errs: string[] }).errs = errors;
  await page.goto('/');
});
test.afterEach(async ({ page }) => { expect((page as unknown as { errs: string[] }).errs).toEqual([]); await expect(page.locator('body')).not.toContainText(/avelios/i); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); });

test('Szenario B: Hauptdemo vollständig manuell', async ({ page: p }) => {
  await p.getByRole('link', { name: 'OP-Plan' }).first().click(); await shot(p, '01-plan');
  await p.locator('[data-case=b]').click();
  await expect(p.getByTestId('readiness')).toContainText('7 von 7'); await shot(p, '02-bereit');
  // New finding after clearance
  await btn(p, /^Demosteuerung/).click(); await demo(p).getByRole('button', { name: 'Neuen Laborbefund simulieren' }).click(); await shot(p, '03-demo');
  await expect(p.getByTestId('readiness')).toContainText('4 von 7'); await btn(p, 'Demosteuerung schließen').click();
  await role(p, 'pfl'); await expect(primary(p)).toBeDisabled(); await expect(p.getByText('Derzeit nicht möglich')).toBeVisible(); await shot(p, '04-blockiert');
  await role(p, 'anae'); await shot(p, '05-anae'); await primary(p).click();
  await dlg(p).getByText('Weitere Diagnostik erforderlich').click(); await dlg(p).getByLabel('Kontroll-Blutbild').check(); await dlg(p).getByLabel('Blutgruppe und Antikörpersuchtest').check(); await dlg(p).getByLabel('Begründung').fill('Hb-Abfall abklären'); await shot(p, '06-review');
  await btn(p, 'Befund prüfen und Diagnostik anfordern').click(); await expect(primary(p)).toBeDisabled();
  await role(p, 'chir'); await shot(p, '07-chir'); await primary(p).click();
  await btn(p, /^Demosteuerung/).click(); await demo(p).getByRole('button', { name: 'Angeforderte Befunde eintreffen lassen' }).click(); await btn(p, 'Demosteuerung schließen').click();
  await role(p, 'anae');
  for (let i = 0; i < 2; i++) { await primary(p).click(); await dlg(p).getByText('Für die Freigabe ausreichend bewertet').click(); await btn(p, 'Prüfung bestätigen').click(); }
  await expect(primary(p)).toHaveText('Freigabe erneut prüfen'); await primary(p).click(); await dlg(p).getByText('Ich habe die aktuellen Befunde').click(); await shot(p, '08-freigabe'); await btn(p, 'Freigabe bestätigen').click();
  await expect(p.getByTestId('readiness')).toContainText('6 von 7');
  await p.getByTestId('weiter-als').click(); await confirmAll(p, 'station'); await shot(p, '09-station'); await primary(p).click(); await dlg(p).getByText('Ich habe die aktuellen Befunde').click(); await btn(p, 'Freigabe bestätigen').click();
  await expect(p.getByTestId('readiness')).toContainText('7 von 7');
  // The update reaches the coordinator
  await role(p, 'koord'); await btn(p, /^Mitteilungen/).click(); await expect(p.getByText('Anästhesiologische Freigabe nach erneuter Prüfung bestätigt.')).toBeVisible(); await shot(p, '10-mitteilungen'); await p.keyboard.press('Escape');
  await role(p, 'pfl'); await primary(p).click();
  await expect(p.locator('[data-phase="3"]')).toHaveAttribute('data-state', 'Aktuelle Phase');
  // Viewing an earlier phase does not change the case
  await p.locator('[data-phase="1"]').click(); await expect(p.getByText('Der Fall befindet sich in')).toBeVisible(); await shot(p, '11-ansicht'); await btn(p, 'Zur aktuellen Phase').click(); await expect(p.locator('[data-phase="3"]')).toHaveAttribute('data-state', 'Aktuelle Phase');
  // Sign-in
  await role(p, 'op'); await primary(p).click(); await expect(p.locator('[data-item="signin1.identitaet"]')).toContainText('Hartwig, Thomas'); await p.locator('[data-item="signin1.markierung"]').getByRole('button', { name: /^Nicht zutreffend/ }).click(); await confirmAll(p, 'signin1'); await shot(p, '12-signin1');
  await role(p, 'anae'); await expect(primary(p)).toBeDisabled(); await confirmAll(p, 'signin2'); await primary(p).click();
  await expect(p.locator('[data-phase="4"]')).toHaveAttribute('data-state', 'Aktuelle Phase'); await shot(p, '13-intraop');
  for (const n of ['Standardmonitoring angelegt', 'Narkoseeinleitung', 'Antibiotikaprophylaxe verabreicht']) { await p.getByTestId('workspace').getByRole('button', { name: n }).click(); await dlg(p).getByRole('button', { name: 'Ereignis dokumentieren' }).click(); }
  await primary(p).click();
  await role(p, 'chir'); await expect(p.getByText('Schnitt nicht freigegeben')).toBeVisible();
  await role(p, 'op'); await p.locator('[data-item="timeout.implantate"]').scrollIntoViewIfNeeded(); await confirmAll(p, 'timeout'); await shot(p, '14-timeout'); await primary(p).click();
  await role(p, 'chir'); await primary(p).click(); await p.locator('[data-phase="4"]').click();
  await btn(p, /^Demosteuerung/).click(); await btn(p, 'Laufender Eingriff').click(); await btn(p, 'Demosteuerung schließen').click(); await shot(p, '15-verlauf');
  await primary(p).click(); await expect(p.locator('[data-phase="5"]')).toHaveAttribute('data-state', 'Aktuelle Phase');
  // Count discrepancy
  await role(p, 'op'); await btn(p, 'Abweichung melden: Zählkontrolle Tücher und Tupfer').click(); await dlg(p).getByLabel('Beschreibung').fill('Ein Bauchtuch fehlt'); await dlg(p).getByRole('button', { name: 'Abweichung melden' }).click(); await expect(primary(p)).toBeDisabled(); await shot(p, '16-differenz');
  await btn(p, 'Abweichung klären').first().click(); await dlg(p).getByLabel('Klärung und Ergebnis').fill('Tuch gefunden, Zählung vollständig'); await btn(p, 'Klärung dokumentieren').click();
  await btn(p, /Scan simuliert/).click(); await btn(p, /^Sigmaresektat erfassen/).click(); await confirmAll(p, 'abschluss');
  await role(p, 'chir'); await primary(p).click(); await dlg(p).getByText('Ich habe den dokumentierten Eingriff').click(); await shot(p, '17-anordnungen'); await btn(p, 'Eingriff und Anordnungen bestätigen').click();
  await role(p, 'op'); await primary(p).click(); await role(p, 'anae'); await primary(p).click(); await dlg(p).getByText('Extubiert, ausreichende').click(); await btn(p, 'Status dokumentieren').click(); await shot(p, '18-signout'); await primary(p).click();
  // Handover without reports
  await expect(p.locator('[data-phase="6"]')).toHaveAttribute('data-state', 'Aktuelle Phase'); await primary(p).click(); await shot(p, '19-uebergabe'); await btn(p, 'Entwurf prüfen und bereitstellen').click();
  await role(p, 'awr'); await expect(primary(p)).toBeDisabled(); const sec = btn(p, /^Abschnitt geprüft/); while (await sec.count()) await sec.first().click(); await primary(p).click();
  await expect(p.getByText('Versorgung übernommen')).toBeVisible(); await expect(p.getByText('Fehlende Dokumentation hält die Verlegung nicht auf')).toBeVisible(); await shot(p, '20-uebernommen');
  await role(p, 'anae'); await primary(p).click(); await primary(p).click();
  await role(p, 'chir'); await primary(p).click(); await p.getByLabel('OP-Bericht, Entwurf').scrollIntoViewIfNeeded(); await shot(p, '21-bericht'); await primary(p).click(); await primary(p).click(); await dlg(p).getByRole('button', { name: 'Fall abschließen' }).click();
  await expect(p.getByText('Fall abgeschlossen').first()).toBeVisible(); await shot(p, '22-abschluss');
  // State survives reload, reset restores the start
  await p.reload(); await expect(p.getByText('Fall abgeschlossen').first()).toBeVisible();
  await btn(p, /^Demosteuerung/).click(); await btn(p, 'Demo zurücksetzen').click(); await p.getByRole('link', { name: 'OP-Plan' }).first().click(); await p.locator('[data-case=b]').click(); await expect(p.getByTestId('readiness')).toContainText('7 von 7');
});

test('Szenario C: Notfallpfad, Abweichung und Ablehnung', async ({ page: p }) => {
  await p.goto('/#/fall/c'); await role(p, 'anae'); await expect(p.getByText('Ablehnung: Transfusion von Fremdblut').first()).toBeVisible(); await shot(p, '30-c');
  await btn(p, 'Abweichung begründen').click(); for (const l of ['Begründung', 'Risikobewertung', 'Maßnahmen zur Risikominderung']) await dlg(p).getByLabel(l, { exact: true }).fill('Dokumentiert'); await shot(p, '31-abweichung'); await btn(p, 'Abweichung dokumentieren').click();
  await expect(p.locator('[data-readiness=befunde]')).toHaveAttribute('data-status', 'abweichung');
  await btn(p, 'Weitere Aktionen').click(); await p.getByRole('menuitem', { name: 'Notfallpfad aktivieren' }).click(); await dlg(p).getByLabel('Medizinische Begründung').fill('Kreislaufinstabilität'); await shot(p, '32-notfall'); await dlg(p).getByRole('button', { name: 'Notfallpfad aktivieren' }).click();
  await role(p, 'pfl'); await primary(p).click(); await role(p, 'anae'); await primary(p).click(); await expect(p.locator('[data-phase="4"]')).toHaveAttribute('data-state', 'Aktuelle Phase');
  await p.locator('[data-phase="3"]').click(); await expect(p.locator('[data-item="signin1.identitaet"]')).toContainText('Nicht bestätigt'); await shot(p, '33-c-signin');
  await role(p, 'chir'); await p.locator('[data-phase="4"]').click(); await btn(p, 'Bereits erfolgten Schnitt dokumentieren').click(); await expect(dlg(p).getByText('Es liegt kein bestätigtes Time-out vor')).toBeVisible(); await dlg(p).getByRole('button', { name: 'Ereignis dokumentieren' }).click(); await expect(p.getByText('Schnitt ohne bestätigtes Time-out dokumentiert').first()).toBeVisible(); await shot(p, '34-c-schnitt');
  await p.getByRole('link', { name: 'Dokumentation' }).click(); await shot(p, '35-nachdoku');
});

test('Szenario A und Checkpoints', async ({ page: p }) => {
  await btn(p, /^Demosteuerung/).click(); await btn(p, /Elektiver Standardeingriff/).click();
  for (const [cp, phase] of [['OP-Aufnahme und Sign-in', 3], ['Vor dem Time-out', 4], ['Laufender Eingriff', 4], ['OP-Abschluss und Sign-out', 5], ['Postoperative Übergabe', 6]] as const) { await btn(p, cp).click(); await expect(p.locator(`[data-phase="${phase}"]`)).toHaveAttribute('data-state', 'Aktuelle Phase'); }
  await btn(p, 'Demosteuerung schließen').click(); await p.getByRole('link', { name: 'Verlauf' }).click(); await expect(p.getByTestId('workspace').getByText('Demo', { exact: true }).first()).toBeVisible(); await shot(p, '40-verlauf');
});

test('Navigation, Anmeldung und Einstellungen', async ({ page: p }) => {
  await shot(p, '50-start');
  for (const [l, f] of [['Patient:innen', '51-patienten'], ['Aufgaben', '52-aufgaben'], ['Auswertungen', '53-auswertungen'], ['Einstellungen', '54-einstellungen']]) { await p.getByRole('link', { name: l }).first().click(); await expect(p.getByRole('heading', { level: 1 })).toHaveText(l); await shot(p, f); }
  await p.keyboard.press('Control+k'); await p.keyboard.type('Krüger'); await p.keyboard.press('Enter'); await expect(p.getByRole('heading', { level: 1 })).toHaveText('Krüger, Helga');
  for (const s of ['Fallübersicht', 'Befunde', 'Checklisten', 'Dokumentation', 'Verlauf']) await p.getByRole('link', { name: s }).click();
  await role(p, 'chir'); await p.getByRole('link', { name: 'OP-Plan' }).first().click(); await btn(p, 'Eingriff anmelden').click(); await shot(p, '55-anmelden'); await dlg(p).getByRole('button', { name: 'Eingriff anmelden' }).click(); await expect(p.getByRole('heading', { level: 1 })).toHaveText('Sommer, Petra');
  await role(p, 'koord'); for (const r of ['Personal', 'OP-Saal', 'Geräte und Instrumente', 'Postoperative Bettkapazität']) await btn(p, `${r} bestätigen`).last().click(); await shot(p, '56-planung'); await primary(p).click(); await expect(p.locator('[data-phase="2"]')).toHaveAttribute('data-state', 'Aktuelle Phase');
});
