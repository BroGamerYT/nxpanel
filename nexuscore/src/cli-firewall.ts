import path from 'node:path';
import { config } from './config/index.js';
import { FirewallManager } from './system/firewall.js';

/**
 * `nexuscore firewall-entfernen`: alle Firewall-Freigaben entfernen, die der Core fuer Spielserver angelegt hat.
 * Ruft der Windows-Installer beim Deinstallieren auf (nicht beim Update). Bleiben die Daten liegen und wird der Core
 * spaeter wieder installiert, legt er die Freigaben beim naechsten Start eines Servers neu an.
 */
export async function runFirewallCli(firewall = new FirewallManager(path.join(config.dataDir, 'firewall-rules.json')), print = (line: string): void => console.log(line)): Promise<number> {
  if (!firewall.available) {
    print('Firewall-Freigaben je Spiel gibt es nur unter Windows.');
    return 0;
  }
  const { removed, failed } = await firewall.closeAll();
  print(`Firewall-Freigaben entfernt: ${removed.length}`);
  for (const f of failed) print(`Nicht entfernt: ${f.name} (${f.message})`);
  return failed.length ? 1 : 0;
}
