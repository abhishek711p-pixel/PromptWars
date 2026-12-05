import { createApp } from './app.js';

const port = Number(process.env.PORT) || 3000;

// Learner progress lives in the browser. The server keeps only short-lived session data in memory.
const server = createApp().listen(port, () => {
  console.log(`Binary Learners listening on port ${port}`);
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
