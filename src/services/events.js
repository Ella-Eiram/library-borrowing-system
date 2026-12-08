// [Topic: Callback functions + built-in modules: events, fs]
// The app emits events when something important happens; listeners react without slowing the request.
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

export const libraryEvents = new EventEmitter();

function writeEventLog(type, data) {
  const line = `${new Date().toISOString()} ${type} ${JSON.stringify(data)}\n`;
  fs.mkdir(config.logDir, { recursive: true }, (mkdirErr) => {
    if (mkdirErr) return console.error('Could not create log folder:', mkdirErr.message);
    // Node.js callback API: fs.appendFile(path, data, callback)
    fs.appendFile(path.join(config.logDir, 'events.log'), line, (err) => {
      if (err) console.error('Could not write event log:', err.message);
    });
  });
}

// EventEmitter listeners are callbacks too.
libraryEvents.on('loan:created', (loan) => writeEventLog('loan:created', loan));
libraryEvents.on('loan:returned', (loan) => writeEventLog('loan:returned', loan));
libraryEvents.on('fine:paid', (loan) => writeEventLog('fine:paid', loan));
libraryEvents.on('notice:created', (notice) => writeEventLog('notice:created', notice));
