// Loads the game's core scripts into globalThis.CC, in the same order as index.html.
const fs = require('fs');
const path = require('path');
['util', 'data', 'maps', 'setup', 'terrain', 'pathfind', 'world', 'disaster', 'ai', 'boss'].forEach(function (f) {
  const file = path.join(__dirname, '..', 'js', 'core', f + '.js');
  if (fs.existsSync(file)) require(file);
});
module.exports = globalThis.CC;
