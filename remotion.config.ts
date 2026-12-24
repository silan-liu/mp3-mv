import fs from 'node:fs';
import { Config } from '@remotion/cli/config';

Config.setPublicDir('./songs');
Config.setVideoImageFormat('jpeg');
Config.setOverwriteOutput(true);

const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (fs.existsSync(macChrome)) {
  Config.setBrowserExecutable(macChrome);
  Config.setChromeMode('chrome-for-testing');
}
