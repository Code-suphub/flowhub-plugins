const {test}=require('node:test'),assert=require('node:assert/strict');
const {flag,expiry}=require('../src/widget/metadata.cjs');
test('optional country and expiry render without fabricated defaults',()=>{assert.equal(flag('SG'),'🇸🇬');assert.equal(flag(''), '');assert.equal(flag('<x>'),'');assert.equal(expiry(null),null);assert.equal(expiry(undefined),null);});
test('countdown handles future, expired and exact expiry',()=>{assert.equal(expiry(90000000,0).text,'剩余 1 天 1 小时');assert.equal(expiry(0,3600000).text,'已过期 1 小时 0 分钟');assert.equal(expiry(0,0).text,'已到期');assert.equal(expiry(8*86400000,0).urgent,false);assert.equal(expiry(86400000,0).urgent,true);});

const {traffic}=require('../src/widget/metadata.cjs');
test('traffic distinguishes exhausted quota from missing and stale data',()=>{const at='2026-09-13T00:00:00Z',now=Date.parse(at);assert.match(traffic({remaining:0,total:1073741824,at},now).label,/剩余 0\/1 GiB/);assert.match(traffic(null,now).hint,/请先配置/);assert.match(traffic({remaining:9,total:10,at},now+900001).hint,/已过期/);assert.match(traffic({error:'<script>'},now).hint,/查询失败/);assert.doesNotMatch(traffic({error:'<script>'},now).hint,/<script>/);});

test('small but nonzero cloud usage stays visible in the remaining quota',()=>{
 const at='2026-09-13T00:00:00Z',now=Date.parse(at),gib=1073741824;
 assert.equal(traffic({remaining:299.98*gib,total:300*gib,at},now).label,'剩余 299.98/300 GiB');
});

test('local usage keeps its number but moves the collection caveat to the tooltip',()=>{
 const at='2026-09-13T00:00:00Z',now=Date.parse(at);
 assert.equal(traffic({mode:'usage',used:2e9,divisor:1e9,at},now).label,'估算已用 2 GB');
 assert.doesNotMatch(traffic({mode:'usage',used:2e9,divisor:1e9,at},now).label,/本期/);
 assert.match(traffic({scope:'account',remaining:9e9,total:10e9,divisor:1e9,at},now).label,/共享剩余 9\/10 GB/);
 assert.match(traffic({scope:'region:us-east',remaining:0,total:1e9,divisor:1e9,at},now).label,/共享剩余 0\/1 GB/);
 assert.match(traffic({mode:'usage',used:2e9,at},now+900001).hint,/已过期/);
 assert.equal(traffic({mode:'usage',used:1048576,partial:true,at},now).label,'已采集 1 MiB');
 assert.match(traffic({mode:'usage',used:1048576,partial:true,at},now).title,/历史不完整/);
 assert.equal(traffic({mode:'usage',used:250*1073741824,bootBaseline:true,at},now).label,'估算已用 250 GiB');
 assert.match(traffic({mode:'usage',used:250*1073741824,bootBaseline:true,at},now).title,/开机时间吻合/);
 assert.equal(traffic({mode:'usage',used:40.76*1073741824,total:500*1073741824,partial:true,at},now).label,'已采集 40.76/500 GiB');
 assert.match(traffic({mode:'usage',used:40.76*1073741824,total:500*1073741824,partial:true,at},now).title,/配置额度，不代表可用余额/);
 assert.equal(traffic({mode:'usage',used:1048576,total:500*1073741824,partial:true,at},now).label,'已采集 1 MiB/500 GiB');
});

test('failed SSH monitoring suppresses historical local traffic without masking independent sources',()=>{
 const at='2026-10-10T00:00:00Z',now=Date.parse(at);
 const usage={source:'localSsh',mode:'usage',used:302.69*1073741824,total:500*1073741824,partial:true,at};
 assert.equal(traffic(usage,now,'healthy').label,'已采集 302.69/500 GiB');
 for(const status of ['error','stale','unknown']){
  const result=traffic(usage,now,status);
  assert.equal(result.kind,'empty');assert.equal(result.label,'流量 —');assert.match(result.hint,/SSH/);
 }
 const legacy={...usage};delete legacy.source;
 assert.equal(traffic(legacy,now,'error').kind,'empty');
 assert.equal(traffic({...usage,source:'localNet'},now,'error').kind,'usage');
 assert.match(traffic({...usage,source:'localNet'},now,'error').title,/Netdata 独立采集/);
 assert.equal(traffic({remaining:9e9,total:10e9,divisor:1e9,at},now,'error').label,'剩余 9/10 GB');
 assert.equal(traffic({mode:'usage',used:2e9,divisor:1e9,at},now,'error').label,'估算已用 2 GB');
 assert.equal(traffic(usage,now+900001,'healthy').kind,'empty');
});

test('ZgoCloud screenshot value is collected SSH traffic, not a provider balance',()=>{
 const at='2026-11-16T07:14:39.665Z',now=Date.parse(at);
 const value=traffic({source:'localSsh',mode:'usage',partial:true,used:540123828605,total:536870912000,at},now,'healthy');
 assert.equal(value.label,'已采集 503.03/500 GiB');
 assert.match(value.title,/SSH 网卡采集/);
 const zgoAuth = traffic({error:'zgoCloud 认证已过期，请重新从浏览器复制 Cookie 和 XSRF Token'},now);
 assert.equal(zgoAuth.label,'流量需认证');
 assert.equal(zgoAuth.zgoCloudAuth,true);
 assert.equal(traffic({error:'其他服务商认证已过期'},now).zgoCloudAuth,undefined);
 assert.equal(traffic({mode:'usage',used:84000000,divisor:1e9,partial:true,at},now).label,'已采集 84 MB');
});
