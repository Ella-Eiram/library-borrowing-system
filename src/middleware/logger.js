// Custom middleware: logs every request (method, URL, status, time) to the console and logs/access.log.
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

let stream = null;
function getStream() {
  if (!stream) {
    fs.mkdirSync(config.logDir, { recursive: true }); // runs once, on the first request
    stream = fs.createWriteStream(path.join(config.logDir, 'access.log'), { flags: 'a' });
  }
  return stream;
}

export function requestLogger(req, res, next) {
  const started = process.hrtime.bigint();
  // 'finish' is an event: this callback runs after the response is sent.
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    const line = `${new Date().toISOString()} ${req.method} ${req.originalUrl} ${res.statusCode} ${ms.toFixed(1)}ms`;
    if (config.env !== 'test') {
      console.log(line);
      getStream().write(`${line}\n`);
    }
  });
  next();
}
