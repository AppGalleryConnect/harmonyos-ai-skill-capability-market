// Isolate the CLI from the machine's real installation and catch directory searches.
const fs = require('node:fs/promises');
const path = require('node:path');
const { syncBuiltinESMExports } = require('node:module');

const platform = process.env.TEST_DEVECO_PLATFORM;
const defaultApp = path.join(path.sep, 'Applications', 'DevEco-Studio.app');
Object.defineProperty(process, 'platform', { value: platform });
fs.stat = async file => {
  if (platform === 'darwin' && file === defaultApp)
    throw Object.assign(new Error('Fixture installation is absent'), { code: 'ENOENT' });
  throw new Error('Unexpected installation lookup: ' + file);
};
fs.access = async file => { throw new Error('Unexpected installation lookup: ' + file); };
fs.opendir = fs.readdir = async directory => {
  throw new Error('Unexpected directory search: ' + directory);
};
syncBuiltinESMExports();
