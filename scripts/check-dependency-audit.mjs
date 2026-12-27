import {spawnSync} from 'node:child_process';

const auditRun=spawnSync(process.platform==='win32'?'npm.cmd':'npm',['audit','--json'],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
let report;
try{
 report=JSON.parse(auditRun.stdout);
}catch{
 process.stderr.write(auditRun.stderr||auditRun.stdout||'npm audit did not return JSON\n');
 process.exit(1);
}
const findings=Object.entries(report.vulnerabilities??{});
if(auditRun.error||auditRun.status!==0||findings.length>0){
 console.error('Dependency audit failed: '+findings.length+' vulnerability finding(s).');
 for(const [name,item] of findings){
  console.error(name+': '+item.severity+'; via='+JSON.stringify(item.via));
 }
 if(findings.length===0)process.stderr.write(auditRun.stderr||'npm audit exited unsuccessfully.\n');
 process.exit(1);
}
console.log('Dependency audit clean: 0 vulnerabilities.');
