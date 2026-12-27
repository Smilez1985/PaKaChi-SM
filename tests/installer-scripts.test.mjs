import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

const exec=promisify(execFile);
const root=process.cwd();

test('Linux installer passes the POSIX shell parser',async()=>{
 await exec('bash',['-n',join(root,'install.sh')],{timeout:10000});
});

test('Windows installer passes the PowerShell parser when pwsh is available',async t=>{
 try{await exec('pwsh',['-NoProfile','-Command','$PSVersionTable.PSVersion.ToString()'],{timeout:10000});}
 catch(error){if(error.code==='ENOENT'){t.skip('PowerShell Core is not installed on this runner.');return;}throw error;}
 const file=join(root,'install.ps1');
 const command="$tokens=$null;$errors=$null;[System.Management.Automation.Language.Parser]::ParseFile('" + file.replace(/'/g,"''") + "',[ref]$tokens,[ref]$errors)|Out-Null;if($errors.Count){$errors|ForEach-Object{Write-Error $_};exit 1}";
 await exec('pwsh',['-NoProfile','-Command',command],{timeout:10000});
});

test('installer state CLI persists backend selection and keeps local paths across API mode',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'pakachi-installer-cli-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const file=join(dir,'.pakachi','installer-state.json'),script=join(root,'scripts','installer-state.mjs'),repo=join(dir,'TripoSR');
 await exec(process.execPath,[script,'--file',file,'--backend','local','--repo',repo]);
 await exec(process.execPath,[script,'--file',file,'--backend','api']);
 const shown=await exec(process.execPath,[script,'--file',file,'--show']);
 const state=JSON.parse(shown.stdout);
 assert.equal(state.backend,'api');assert.equal(state.tripoRepo,resolve(repo));
 assert.equal(JSON.parse(await readFile(file,'utf8')).backend,'api');
});

test('both installers expose explicit local/API modes and never remove the chosen install directory',async()=>{
 const ps=await readFile(join(root,'install.ps1'),'utf8'),sh=await readFile(join(root,'install.sh'),'utf8');
 assert.match(ps,/ValidateSet\('local','api'\)/);assert.match(ps,/\$selected -eq 'local'/);assert.match(ps,/API-Backend gewählt/);
 assert.match(sh,/backend == local/);assert.match(sh,/backend == api/);assert.match(sh,/API-Backend gewählt/);
 assert.doesNotMatch(ps,/Remove-Item[^\n]*\$InstallPath/i);
 assert.doesNotMatch(sh,/rm\s+-rf\s+["']?\$dest/);
});
