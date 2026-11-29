import { createApp } from "./app";
import { config } from "./config";
import { setDb } from "./db";
import { openDb } from "./db-open";

setDb(await openDb(config.DATABASE_URL, config.DB_POOL_MAX));

createApp().listen(config.PORT, () => {
  console.log(`RupaKata API jalan di http://localhost:${config.PORT}  (dokumentasi: /docs)`);
});
