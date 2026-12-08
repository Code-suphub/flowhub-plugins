import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {extname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export function chromeExecutable() {
  return [process.env.CHROME_PATH,'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium'].find(path=>path&&existsSync(path));
}

// Uses an isolated headless process/profile and a fake parent, never a running
// FlowHub instance or its installed build. All executed scripts stay external.
export async function checkCardBrowser(packageRoot) {
  const chrome=chromeExecutable();
  if(!chrome)throw Error('Set CHROME_PATH to run the card browser regression');
  const profile=await mkdtemp(join(tmpdir(),'flowhub-card-browser-'));
  const fixtures=fileURLToPath(new URL('../tests/fixtures/',import.meta.url));
  const root=resolve(packageRoot);
  const {promise: completed, resolve: complete}=Promise.withResolvers();
  const server=createServer(async(request,response)=>{
    try {
      const url=new URL(request.url,'http://localhost');
      const path=resolve(root,'.'+url.pathname);
      if(!path.startsWith(root+'/')){response.writeHead(403).end();return;}
      const type={'.html':'text/html','.js':'text/javascript','.css':'text/css'}[extname(path)];
      const origin=`http://127.0.0.1:${server.address().port}`;
      response.setHeader('Content-Type',(type||'text/plain')+'; charset=utf-8');
      response.setHeader('Content-Security-Policy',`default-src 'none'; script-src ${origin}; style-src ${origin} 'unsafe-inline'; img-src ${origin} data:; frame-src ${origin}; connect-src ${origin}; base-uri 'none'; form-action 'none'`);
      let content;
      if(url.pathname==='/__result'&&request.method==='POST'){
        const chunks=[];
        let size=0;
        for await(const chunk of request){
          size+=chunk.length;
          if(size>65536){response.writeHead(413).end();return;}
          chunks.push(chunk);
        }
        const result=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        response.writeHead(204).end();
        complete(result);
        return;
      }
      if(url.pathname==='/__test.html')content='<!doctype html><body><pre id="result">pending</pre><script src="/__report.js"></script><script src="/__test.js"></script>';
      else if(url.pathname==='/__report.js')content=`
        const result=document.querySelector('#result');
        const observer=new MutationObserver(()=>{
          const body=result.textContent;
          if(body==='pending')return;
          observer.disconnect();
          void fetch('/__result',{method:'POST',body});
        });
        observer.observe(result,{childList:true,characterData:true,subtree:true});`;
      else if(url.pathname==='/__test.js')content=await readFile(join(fixtures,'card-browser.js'),'utf8');
      else if(url.pathname==='/__probe.js')content=await readFile(join(fixtures,'card-probe.js'),'utf8');
      else content=await readFile(path,'utf8');
      if(url.searchParams.has('probe'))content=content.replace('<head>','<head><script src="/__probe.js"></script>');
      response.end(content);
    } catch {response.writeHead(404).end();}
  });
  let child;
  try {
    await new Promise((resolve,reject)=>{
      server.once('error',reject);
      server.listen(0,'127.0.0.1',()=>{
        server.off('error',reject);
        resolve();
      });
    });
    const url=`http://127.0.0.1:${server.address().port}/__test.html`;
    const args=[
      '--headless=new',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--disable-gpu',
      '--disable-background-networking',
    ];
    // A temporary Chrome profile still uses the macOS login keychain by default.
    if(process.platform==='darwin')args.push('--use-mock-keychain');
    child=spawn(chrome,[...args,url],{stdio:['ignore','ignore','pipe']});
    let stderr='';
    child.stderr.on('data',chunk=>{stderr=(stderr+chunk).slice(-1000);});
    return await new Promise((done,reject)=>{
      const timeout=setTimeout(()=>reject(Error(`Card browser regression timed out\n${stderr}`)),90000);
      completed.then(result=>{clearTimeout(timeout);done(result);});
      child.once('error',error=>{clearTimeout(timeout);reject(error);});
      child.once('exit',code=>{clearTimeout(timeout);reject(Error(`Chrome exited before the card assertions completed (${code})\n${stderr}`));});
    });
  } finally {
    if(child&&child.exitCode===null)child.kill('SIGTERM');
    if(server.listening)await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
    await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  }
}

if(process.argv[1]===fileURLToPath(import.meta.url)) {
  const result=await checkCardBrowser(process.argv[2]);
  console.log(JSON.stringify(result,null,2));
  if(!result.ok)process.exitCode=1;
}
