import { describe, expect, it } from 'vitest';
import { runFirewallCli } from '../src/cli-firewall.js';
import { ConsoleLines, decodeConsole } from '../src/system/console-text.js';
import { FirewallManager } from '../src/system/firewall.js';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

describe('Ausgabe fremder Programme', () => {
  const satz = 'Zugriff verweigert: Datei für größere Übung geöffnet, Ä Ö ß';
  const cp850 = Buffer.from([...satz].map((c) => ({ ü: 0x81, ä: 0x84, ö: 0x94, Ä: 0x8e, Ö: 0x99, Ü: 0x9a, ß: 0xe1 })[c] ?? c.charCodeAt(0)));

  it('liest UTF-8, den DOS- und den Windows-Zeichensatz', () => {
    expect(decodeConsole(Buffer.from(`${satz} ✓ 日本`), 'win32')).toBe(`${satz} ✓ 日本`);
    expect(decodeConsole(cp850, 'win32')).toBe(satz);
    expect(decodeConsole(Buffer.from(satz, 'latin1'), 'win32')).toBe(satz);
    expect(decodeConsole(Buffer.from('gr\xfcn', 'latin1'), 'linux')).toBe('gr\ufffdn');
  });

  it('bekommt der 850-Tabelle jedes Zeichen zugeordnet', () => {
    const all = Buffer.from([...Array(38).fill(0x81), ...Array.from({ length: 128 }, (_, i) => i + 0x80)]);
    const text = decodeConsole(all, 'win32').slice(38);
    expect([...text]).toHaveLength(128);
    expect([text[0x81 - 0x80], text[0xe1 - 0x80], text[0xc4 - 0x80], text[0xf8 - 0x80], text[0xff - 0x80]]).toEqual(['ü', 'ß', '─', '°', '\u00a0']);
  });

  it('zerbricht kein Zeichen an der Grenze zweier Pakete', () => {
    const bytes = Buffer.from('erste größe\r\n\r\nzweite ✓\nrest ü');
    for (let cut = 0; cut <= bytes.length; cut++) {
      const lines = new ConsoleLines();
      const got = [...lines.push(bytes.subarray(0, cut)), ...lines.push(bytes.subarray(cut))];
      expect([...got, lines.flush()]).toEqual(['erste größe', 'zweite ✓', 'rest ü']);
      expect(lines.flush()).toBeNull();
    }
  });

  it('nimmt auf Wunsch auch ein einzelnes \\r als Zeilenende', () => {
    expect(new ConsoleLines({ carriageReturn: true }).push(Buffer.from('10 %\r20 %\r\nfertig\n'))).toEqual(['10 %', '20 %', 'fertig']);
  });
});

describe('nexuscore firewall-entfernen', () => {
  it('entfernt alle eigenen Regeln, keine fremden', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-fw-'));
    const rules = new Set(['Fremde Regel']);
    const run = async (args: string[]) => {
      const name = args.find((a) => a.startsWith('name='))!.slice(5);
      if (args[2] === 'add') rules.add(name);
      if (args[2] === 'delete') return { code: rules.delete(name) ? 0 : 1, out: '' };
      return { code: rules.has(name) ? 0 : 1, out: '' };
    };
    const file = path.join(dir, 'firewall-rules.json');
    const manager = new FirewallManager(file, run, 'win32');
    await manager.open('a', 'C:\\s\\a\\a.exe');
    await manager.open('b', 'C:\\s\\b\\b.exe');
    expect(rules.size).toBe(3);
    const out: string[] = [];
    expect(await runFirewallCli(manager, (l) => out.push(l))).toBe(0);
    expect([...rules]).toEqual(['Fremde Regel']);
    expect(out).toEqual(['Firewall-Freigaben entfernt: 2']);
    expect(await manager.records()).toEqual([]);
    expect(await runFirewallCli(new FirewallManager(file, run, 'linux'), () => {})).toBe(0);
    await fs.rm(dir, { recursive: true, force: true });
  });
});
