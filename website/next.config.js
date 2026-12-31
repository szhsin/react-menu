const { execSync } = require('node:child_process');
const path = require('node:path');
const { basePath } = require('./basePath');

// GitHub sets the run number in the deploy workflow. Local builds use the defaults in src/utils.
// Next.js also loads this file in its build workers, which inherit the values set here.
const runNumber = process.env.GITHUB_RUN_NUMBER;
if (runNumber && !process.env.NEXT_PUBLIC_VERSION) {
  process.env.NEXT_PUBLIC_VERSION = execSync('npm view @szhsin/react-menu version', {
    encoding: 'utf8'
  }).trim();
  // Build numbers continue from 146, the last manually numbered build
  process.env.NEXT_PUBLIC_BUILD = String(Number(runNumber) + 146);
}

module.exports = {
  reactStrictMode: true,
  output: 'export',
  basePath,
  turbopack: {
    root: path.join(__dirname, '..')
  }
};
