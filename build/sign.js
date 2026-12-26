// Writes out/update.json: the version and the files, signed so installed apps can trust them
const crypto = require('crypto'), fs = require('fs'), update = require('../src/update');
const files = {};
for (const [os, name] of Object.entries(update.NAMES)) {
  const b = fs.readFileSync('/out/' + name); files[os] = { sha256: crypto.createHash('sha256').update(b).digest('hex'), size: b.length };
}
const data = JSON.stringify({ version: process.argv[2], files }), sig = crypto.sign(null, Buffer.from(data), fs.readFileSync('/key.pem', 'utf8')).toString('base64');
const text = JSON.stringify({ data, sig }) + '\n';
update.read(text); // stops here if the key does not match the one in the app
fs.writeFileSync('/out/update.json', text); console.log('Signed update.json for version ' + process.argv[2]);
