import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGroqProvider,ProviderError } from '../src/provider.js';

const cfg={enabled:true,apiKey:'fixture-key-not-real',model:'fixture-model'};
const limits={inputChars:200,outputTokens:42,timeoutMs:50};
const jsonResponse = data => new Response(JSON.stringify(data),{headers:{'content-type':'application/json'}});
const kind = expected => err => err instanceof ProviderError && err.kind === expected;
test('only explicit prompt and fixed text-generation options are POSTed to Groq', async () => {
  const answer='hello!';
  let requested=0;
  const provider=createGroqProvider(cfg,limits,async (url,opts)=>{
    requested++;
    assert.equal(url,'https://api.groq.com/openai/v1/chat/completions');
    assert.equal(opts.redirect,'error');
    assert.equal(opts.headers.Authorization,'Bearer '+cfg.apiKey);
    assert.ok(opts.signal instanceof AbortSignal);
    assert.equal(opts.method,'POST');
    const body=JSON.parse(opts.body);
    assert.equal(body.model,cfg.model);
    assert.equal(body.max_completion_tokens,42);
    assert.equal(body.stream,false);
    assert.equal(body.messages.length,2);
    assert.deepEqual(body.messages[1],{role:'user',content:'my question'});
    assert.equal(body.tools,undefined);
    return jsonResponse({choices:[{message:{content:answer}}]});
  });
  assert.equal(await provider.answer('my question'),answer);
  assert.equal(requested,1);
});

test('disabled and malformed prompt never dispatch requests',async()=>{
  let n=0;
  const fetch=async()=>{n++;return jsonResponse({})};
  await assert.rejects(createGroqProvider({...cfg,enabled:false},limits,fetch).answer('hello'),kind('disabled'));
  const provider=createGroqProvider(cfg,limits,fetch);
  for (const prompt of [null,'','   ','x'.repeat(201)]) {
    await assert.rejects(provider.answer(prompt),kind('invalid_prompt'));
  }
  assert.equal(n,0);
});
test('provider errors and malformed responses are sanitized',async()=>{
  for (const [response,error] of [
    [new Response('secret error body',{status:401}),'upstream_error'],
    [new Response('secret error body',{status:429}),'rate_limited'],
    [jsonResponse({choices:[]}), 'invalid_response'],
    [jsonResponse({choices:[{message:{content:'  '}}]}), 'invalid_response'],
    [new Response('invalid',{headers:{'content-type':'application/json'}}),'invalid_response'],
    [new Response('wrong type'), 'invalid_response'],
    [jsonResponse({choices:[{message:{content:'x'.repeat(270000)}}]}),'invalid_response'],
  ]) {
    const provider=createGroqProvider(cfg,limits,async()=>response);
    await assert.rejects(provider.answer('question'),kind(error));
  }
  const provider=createGroqProvider(cfg,limits,async()=> {throw new Error('secret network error');});
  await assert.rejects(provider.answer('question'),kind('upstream_error'));
});

test('timeout aborts without retries or sensitive errors',async()=>{
  let requests=0;
  const provider=createGroqProvider(cfg,limits,async(_url,{signal})=>{
    requests++;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>resolve(jsonResponse({})),1000);
      signal.addEventListener('abort',()=>{
        clearTimeout(timer);reject(new Error('secret timeout details'));
      },{once:true});
    });
  });
  await assert.rejects(provider.answer('question'),kind('timeout'));
  assert.equal(requests,1);
});
