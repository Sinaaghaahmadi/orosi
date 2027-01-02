// Run after the API, landing and panel have all been promoted.
import assert from 'node:assert/strict';
const [revision,...origins]=process.argv.slice(2);
assert.match(revision??'',/^[a-f0-9]{40}$/);
assert.equal(origins.length,3,'Expected API, landing and panel origins');
assert.equal(new Set(origins.map(origin=>new URL(origin).origin)).size,3);
await Promise.all(origins.map(async origin=>{
  const url=new URL('/api/health',origin);
  assert.equal(url.protocol,'https:');
  const response=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)});
  assert.equal(response.status,200,url.hostname);
  const health=await response.json();
  assert.equal(health.status,'ok',url.hostname);
  assert.equal(health.db,'ok',url.hostname);
  assert.equal(health.revision,revision,url.hostname+' revision mismatch');
  console.log(url.hostname,revision);
}));
