import { createApp, loadConfig } from './app.mjs';

const config = loadConfig();
createApp(config).listen(config.port, () => {
  console.log(`rufreegis proxy on :${config.port} -> ${config.valhallaUrl}`);
});
