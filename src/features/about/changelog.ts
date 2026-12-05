import Constants from 'expo-constants';
import { Platform } from 'react-native';

export type ChangeKind = 'new' | 'fix';

export type Release = {
  version: string;
  /** Release date 'YYYY-MM-DD'. */
  date: string;
  changes: { kind: ChangeKind; it: string; en: string }[];
};

/**
 * What's new in each version, newest first. Update it for every beta:
 * a test checks that the version in app.json has its entry.
 */
export const CHANGELOG: Release[] = [
  {
    version: '0.5.0',
    date: '2026-12-05',
    changes: [
      {
        kind: 'new',
        it: 'Versione web su computer: Home a due colonne con totali, ultime transazioni, budget e crediti accanto alla ciambella',
        en: 'Web version on a computer: two-column Home with totals, latest transactions, budgets and debts beside the donut',
      },
      {
        kind: 'new',
        it: 'Barra laterale con «Nuova spesa», Crediti e debiti, stato della sincronizzazione e avviso di aggiornamento',
        en: 'Sidebar with "New expense", Debts, sync status and the update notice',
      },
      {
        kind: 'new',
        it: 'Transazioni su computer: ricerca sempre visibile, filtri per tipo e conto, dettagli accanto alla lista',
        en: 'Transactions on a computer: search always visible, filters by type and account, details beside the list',
      },
      {
        kind: 'new',
        it: "Finestra Spesa/Entrata larga con le categorie accanto al tastierino; l'importo si scrive con la tastiera e Invio salva",
        en: 'Wide expense/income window with the categories beside the keypad; type the amount on the keyboard, Enter saves',
      },
      {
        kind: 'new',
        it: "Scorciatoie da tastiera: N spesa, E entrata, T trasferimento, / cerca, frecce per il periodo, 1–5 per le sezioni, ? per l'elenco",
        en: 'Keyboard shortcuts: N expense, E income, T transfer, / search, arrows for the period, 1–5 for sections, ? for the list',
      },
      {
        kind: 'new',
        it: 'Statistiche: nuova card Risparmio con la parte delle entrate che resta dopo le spese; su computer le card stanno affiancate',
        en: 'Stats: new Saved card with the share of income left after expenses; on a computer the cards sit side by side',
      },
      {
        kind: 'new',
        it: 'App web sul telefono: avviso di aggiornamento in alto, niente selezione del testo sui pulsanti né "tira per ricaricare", barra di stato del colore del tema',
        en: 'Web app on the phone: update notice at the top, no text selection on buttons or pull-to-refresh, status bar in the theme color',
      },
    ],
  },
  {
    version: '0.4.1',
    date: '2026-12-04',
    changes: [
      {
        kind: 'new',
        it: 'Crediti e debiti: segna chi ti deve dei soldi e a chi li devi tu, con restituzioni anche parziali. Non cambia i saldi né le statistiche',
        en: 'Debts: note down who owes you money and whom you owe, with partial repayments too. Balances and statistics stay the same',
      },
      {
        kind: 'new',
        it: "In Home una riga mostra quanto ti devono e quanto devi, solo quando c'è qualcosa di aperto; sempre raggiungibile da Impostazioni → Dati",
        en: 'On Home a line shows what you are owed and what you owe, only when something is open; always reachable from Settings → Data',
      },
      {
        kind: 'new',
        it: 'Con la sincronizzazione attiva, un pulsante in Home sincronizza subito; tienilo premuto per aprire la Sincronizzazione',
        en: 'With sync on, a button on Home syncs right away; hold it to open Sync',
      },
      {
        kind: 'fix',
        it: 'Versione web: se un aggiornamento arriva mentre la pagina si carica, si ricarica da sola invece di restare ferma',
        en: 'Web version: if an update lands while the page loads, it reloads by itself instead of getting stuck',
      },
    ],
  },
  {
    version: '0.4.0',
    date: '2026-12-04',
    changes: [
      {
        kind: 'new',
        it: 'Sincronizzazione facoltativa tra app, versione web e browser tramite il tuo server Cloudflare, senza account e con i dati cifrati',
        en: 'Optional sync between the app, the web version and the browser through your own Cloudflare server, with no account and encrypted data',
      },
      {
        kind: 'new',
        it: 'Collega un altro dispositivo con un QR o copiando un testo; elenco dei dispositivi collegati e cambio del codice',
        en: 'Connect another device with a QR code or by copying a text; list of connected devices and code change',
      },
      {
        kind: 'new',
        it: 'Al primo collegamento scegli se unire i dati, usare quelli del server o quelli di questo dispositivo',
        en: "On the first connection choose whether to merge the data, use the server's or this device's",
      },
      {
        kind: 'new',
        it: 'Una piccola nuvola in Home avvisa se ci sono modifiche in attesa o un errore di sincronizzazione',
        en: 'A small cloud on Home tells you when changes are waiting or sync fails',
      },
      {
        kind: 'fix',
        it: 'Backup e ripristino restano come prima; con la sincronizzazione attiva il ripristino chiede se inviarlo a tutti i dispositivi',
        en: 'Backup and restore work as before; with sync on, restoring asks whether to send it to every device',
      },
    ],
  },
  {
    version: '0.3.0',
    date: '2026-11-27',
    changes: [
      {
        kind: 'new',
        it: 'Report PDF di un periodo e dei conti scelti: riepilogo, spese per categoria e tutte le transazioni mese per mese',
        en: 'PDF report of any period and accounts: summary, spending by category and every transaction month by month',
      },
      {
        kind: 'new',
        it: 'Gruppi di spesa: ogni categoria è un Bisogno, un Desiderio o un Risparmio, con quote regolabili (50/30/20) confrontate con le entrate',
        en: 'Spending groups: every category is a Need, a Want or Savings, with adjustable targets (50/30/20) compared with your income',
      },
      {
        kind: 'new',
        it: 'Sezione Gruppi nelle Statistiche e anello dei gruppi in Home, attivabile dalle Impostazioni',
        en: 'Groups section in Stats and a groups ring on Home, which can be turned on in Settings',
      },
      {
        kind: 'new',
        it: 'Versione web installabile, anche offline: mancusofra.github.io/budgie',
        en: 'Installable web version, offline too: mancusofra.github.io/budgie',
      },
      {
        kind: 'fix',
        it: 'Aggiornamento a Expo SDK 58',
        en: 'Updated to Expo SDK 58',
      },
    ],
  },
  {
    version: '0.2.0',
    date: '2026-10-08',
    changes: [
      {
        kind: 'new',
        it: 'Spese, entrate e trasferimenti si possono inserire anche con data futura',
        en: 'Expenses, income and transfers can now have a future date',
      },
      {
        kind: 'new',
        it: 'Versione e novità in fondo alle Impostazioni',
        en: 'Version and release notes at the bottom of Settings',
      },
      {
        kind: 'fix',
        it: "L'ordine delle sezioni delle Statistiche si perdeva chiudendo l'app",
        en: 'The order of the Stats sections was lost after closing the app',
      },
      {
        kind: 'fix',
        it: 'Icona e schermata di avvio usavano ancora il vecchio disegno del pappagallino',
        en: 'App icon and launch screen still used the old budgie artwork',
      },
    ],
  },
  {
    version: '0.1.0',
    date: '2026-09-30',
    changes: [{ kind: 'new', it: 'Prima beta di Budgie', en: 'First Budgie beta' }],
  },
];

/** Installed version, e.g. "0.2.0", and build number (if available). */
export function appVersion() {
  const config = Constants.expoConfig;
  const build =
    Platform.OS === 'ios' ? config?.ios?.buildNumber : config?.android?.versionCode?.toString();
  return { version: config?.version ?? '0.0.0', build };
}

export function releaseFor(version: string) {
  return CHANGELOG.find((r) => r.version === version);
}
