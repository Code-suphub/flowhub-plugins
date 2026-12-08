import {execFileSync} from 'node:child_process';
import {mkdirSync,copyFileSync,chmodSync,renameSync,existsSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
if (process.platform !== 'darwin') throw Error('外设中心仅支持在 macOS 构建原生后端');
execFileSync('pnpm',['run','typecheck'],{stdio:'inherit'});
execFileSync('cargo',['build','--release','--manifest-path','backend/Cargo.toml'],{stdio:'inherit'});
mkdirSync('bin',{recursive:true});
const target='bin/.flowhub-device-center-'+process.pid;
copyFileSync('backend/target/release/flowhub-device-center',target);
chmodSync(target,0o700);
renameSync(target,'bin/flowhub-device-center');
const swiftOptions=['swiftc','-O','-target',`${process.arch==='arm64'?'arm64':'x86_64'}-apple-macosx13.0`,'-module-cache-path','backend/target/swift-cache'];
const helpers=[['system-icons','flowhub-device-icons'],['k75','flowhub-k75-probe'],['pattern-unlock','flowhub-pattern-unlock']];
for (const [source, binary] of helpers) {
  execFileSync('xcrun',[...swiftOptions,`native/${source}.swift`,'-o',`bin/${binary}`],{stdio:'inherit'});
}
execFileSync(process.execPath,[fileURLToPath(new URL('../../../scripts/package-plugin.mjs',import.meta.url)),'device-center'],{stdio:'inherit'});
for (const [, binary] of helpers) {
  copyFileSync(`bin/${binary}`,`build/bin/${binary}`);
  chmodSync(`build/bin/${binary}`,0o700);
}
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(homedir(), 'Library/Android/sdk');
const android = join(sdk, 'platforms/android-35/android.jar');
const d8 = join(sdk, 'build-tools/35.0.0/d8');
if (existsSync(android) && existsSync(d8)) {
  const output = 'backend/target/pattern-gesture';
  mkdirSync(output, {recursive: true});
  execFileSync('javac', ['--release', '11', '-classpath', android, '-d', output, 'native/Gesture.java'], {stdio: 'inherit'});
  const gestureClasses = ['Gesture.class', 'Gesture$InputRejected.class'].map(file => join(output, file));
  execFileSync(d8, ['--min-api', '34', '--lib', android, '--output', output, ...gestureClasses], {stdio: 'inherit'});
  execFileSync('jar', ['cf', 'build/bin/pattern-gesture.jar', '-C', output, 'classes.dex'], {stdio: 'inherit'});
  copyFileSync('native/pattern-gesture.py', 'build/bin/pattern-gesture.py');
} else if (process.env.CI) {
  throw Error('外设中心发布构建需要 Android SDK Platform 35 和 Build Tools 35.0.0');
} else {
  console.log('未安装 Android SDK 35 构建工具，本地包跳过 K80 图案解锁');
}
execFileSync('pnpm',['run','build:ui'],{stdio:'inherit'});
execFileSync(process.execPath,['../../scripts/check-built-ui.mjs','build'],{stdio:'inherit'});
