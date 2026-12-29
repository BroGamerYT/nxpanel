import { describe, expect, it } from 'vitest';
import { updateTaskArgs } from '../src/update/core-update.js';

describe('Update-Aufgabe unter Windows', () => {
  it('der Skriptpfad steht in Anfuehrungszeichen (Program Files enthaelt ein Leerzeichen)', () => {
    const [create, run] = updateTaskArgs('C:\\Program Files\\NexusCore\\data\\updates\\apply-update.cmd');
    expect(create![create!.indexOf('/TR') + 1]).toBe('"C:\\Program Files\\NexusCore\\data\\updates\\apply-update.cmd"');
    expect(run![0]).toBe('/Run');
  });
});
