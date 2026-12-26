// Writes the description of the .msi for work PCs, which wixl turns into the package: node msi.js <version> <app folder> <marker file> <icon>
// It installs for everyone on the PC. The paths must be relative, because wixl does not accept others
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const [version, app, marker, icon] = process.argv.slice(2);
const N = 'KeyCourier', UPGRADE = '0B63E0B4-6A7C-46F6-82E2-DD0F586F810E'; // never change it: Windows uses it to recognize earlier versions
const x = s => s.replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';'), hash = s => crypto.createHash('sha256').update(s).digest('hex');
// The same file has the same id in every version
const guid = s => hash(UPGRADE + s).replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*/, '$1-$2-5$3-8$4-$5').toUpperCase();
const parts = [];
const file = (rel, src, inner = '') => { const id = hash(rel).slice(0, 20); parts.push('c' + id);
  return `<Component Id="c${id}" Guid="${guid(rel)}" Win64="yes"><File Id="f${id}" Name="${x(path.posix.basename(rel))}" Source="${x(src)}" KeyPath="yes"/>${inner}</Component>`; };
const start = `<Shortcut Id="start" Directory="ProgramMenuFolder" Name="${N}" Target="[APPDIR]${N}.exe" WorkingDirectory="APPDIR" Icon="icon.ico"/>`;
const folder = rel => fs.readdirSync(path.join(app, rel), { withFileTypes: true }).filter(e => e.name !== '.DS_Store').sort((a, b) => a.name < b.name ? -1 : 1).map(e => {
  const r = path.posix.join(rel, e.name);
  return e.isDirectory() ? `<Directory Id="d${hash(r).slice(0, 20)}" Name="${x(e.name)}">${folder(r)}</Directory>` : file(r, path.posix.join(app, r), r === N + '.exe' ? start : '');
}).join('\n') + (rel === 'resources' ? file('resources/managed', marker) : ''); // tells the app that it must not update itself
const tree = folder('');
console.log(`<?xml version="1.0" encoding="utf-8"?>
<Wix xmlns="http://schemas.microsoft.com/wix/2006/wi"><Product Id="*" Name="${N}" Language="1033" Version="${version}" Manufacturer="Patrick" UpgradeCode="${UPGRADE}">
<Package InstallerVersion="500" Compressed="yes" InstallScope="perMachine"/>
<MajorUpgrade DowngradeErrorMessage="A newer version of ${N} is already installed."/>
<Media Id="1" Cabinet="app.cab" EmbedCab="yes"/>
<Property Id="REINSTALLMODE" Value="amus"/>
<Property Id="WIN10"><RegistrySearch Id="win10" Root="HKLM" Key="SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion" Name="CurrentMajorVersionNumber" Type="raw" Win64="yes"/></Property>
<Condition Message="${N} needs 64-bit Windows 10 or 11.">Installed OR WIN10</Condition>
<Icon Id="icon.ico" SourceFile="${x(icon)}"/><Property Id="ARPPRODUCTICON" Value="icon.ico"/><Property Id="ARPNOMODIFY" Value="1"/><Property Id="ARPURLINFOABOUT" Value="https://github.com/patricklind/KeyCourier"/>
<Directory Id="TARGETDIR" Name="SourceDir"><Directory Id="ProgramMenuFolder"/><Directory Id="ProgramFiles64Folder"><Directory Id="APPDIR" Name="${N}">
${tree}</Directory></Directory></Directory>
<Feature Id="app" Title="${N}" Level="1">${parts.map(p => `<ComponentRef Id="${p}"/>`).join('')}</Feature>
</Product></Wix>`);
