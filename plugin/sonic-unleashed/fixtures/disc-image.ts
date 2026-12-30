/* The player's own disc image, opened for a test that's gated on it: read a part at a time, never whole. */
import fs from 'node:fs';
import type { InputFile } from '@mabelguide/sdk';

export function openImage(file: string): InputFile {
    const fd = fs.openSync(file, 'r');
    return {
        name: 'disc.iso',
        size: fs.fstatSync(fd).size,
        read: (at, length) => {
            const bytes = new Uint8Array(length);
            fs.readSync(fd, bytes, 0, length, at);
            return bytes;
        },
    };
}
