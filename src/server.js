import { createApp } from './app.js';
import { createStoreFromEnv } from './store/index.js';

const port = Number(process.env.PORT) || 3000;
const store = createStoreFromEnv();

if (store.migrate && store.autoMigrate) {
  try {
    await store.migrate();
  } catch (err) {
    // The app still starts: learning works, and progress routes report storage as unavailable.
    console.error(`Database migration failed: ${err.message}`);
  }
}

const server = createApp({ store }).listen(port, () => {
  console.log(`Binary Learners listening on port ${port} (storage: ${store.kind})`);
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => store.close().finally(() => process.exit(0)));
  });
}
