import {test} from 'node:test';
import assert from 'node:assert/strict';
import { ButtonStyle, MessageFlags } from 'discord.js';
import { makeInteractionHandler } from '../src/bot.js';
import { ProviderError } from '../src/provider.js';

const allowedGuild = '987654321098765432';
const config={allowedGuilds:[allowedGuild],limits:{inputChars:100}};
function setup({enabled=true,error,answer='answer @everyone',reserve=true,interaction={}}={}) {
  const calls=[];
  const logs=[];
  const provider={
    enabled,
    async answer(prompt) {calls.push(['answer',prompt]);if(error)throw error;return answer;},
  };
  const limiter={
    reserve(user) {
      calls.push(['reserve',user]);
      return reserve===true?{ok:true,release:()=>calls.push(['released'])}:{ok:false,reason:reserve};
    }
  };
  const makeEvent=patch=>({
    isChatInputCommand:()=>true, commandName:'ask', guildId:allowedGuild, user:{id:'user-1'},
    options:{getString:()=> 'question',getBoolean:()=>true},
    reply:async payload=>calls.push(['reply',payload]),
    deferReply:async payload=>calls.push(['defer',payload]),
    editReply:async payload=>calls.push(['edit',payload]),
    ...interaction,...patch,
  });
  return {handle:makeInteractionHandler({config,provider,limiter,logger:kind=>logs.push(kind)}),calls,logs,makeEvent};
}
test('ask defers privately, invokes provider once, disallows mentions and releases',async()=>{
  const {handle,calls,makeEvent}=setup();
  await handle(makeEvent());
  assert.deepEqual(calls.map(c=>c[0]),['reserve','defer','answer','edit','released']);
  assert.equal(calls[1][1].flags,MessageFlags.Ephemeral);
  assert.deepEqual(calls[2],['answer','question']);
  assert.deepEqual(calls[3][1].allowedMentions.parse,[]);
  assert.equal(calls[3][1].content,'answer @everyone');
});
test('no AI query without consent, allowlisted guild, enabled model and valid question',async()=>{
  for(const {patch,enabled} of [
    {patch:{guildId:null}},
    {patch:{guildId:'unauthorized'}},
    {patch:{options:{getString:()=> 'question',getBoolean:()=>false}}},
    {patch:{options:{getString:()=> 'question',getBoolean:()=>true}},enabled:false},
    {patch:{options:{getString:()=> ' '.repeat(5),getBoolean:()=>true}}},
    {patch:{options:{getString:()=> 'x'.repeat(101),getBoolean:()=>true}}},
    {patch:{user:null}},
  ]) {
    const {handle,calls,makeEvent}=setup({enabled});
    await handle(makeEvent(patch));
    assert.deepEqual(calls.map(c=>c[0]),['reply']);
    assert.equal(calls[0][1].flags,MessageFlags.Ephemeral);
  }
});
test('help and status stay local and private; non-command ignored',async()=>{
  for(const cmd of ['help','status','unknown']){
    const {handle,calls,makeEvent}=setup();
    await handle(makeEvent({commandName:cmd}));
    assert.deepEqual(calls.map(c=>c[0]),['reply']);
    assert.equal(calls[0][1].flags,MessageFlags.Ephemeral);
    if(cmd==='help'){
      const data=calls[0][1];
      const guide=data.embeds[0].toJSON();
      assert.equal(guide.title,'Cerberus AI');
      assert.equal(guide.url,'https://cerberus-ai-b61.pages.dev/');
      assert.match(guide.description,/question is sent to the external AI provider/);
      const button=data.components[0].toJSON().components[0];
      assert.equal(button.style,ButtonStyle.Link);
      assert.equal(button.url,guide.url);
      assert.equal(button.custom_id,undefined);
      assert.deepEqual(data.allowedMentions,{parse:[],repliedUser:false});
    }
  }
  const {handle,calls,makeEvent}=setup();
  await handle(makeEvent({isChatInputCommand:()=>false}));
  assert.deepEqual(calls,[]);
});
test('quota denial does not defer or call provider',async()=>{
  const {handle,calls,makeEvent}=setup({reserve:'daily'});
  await handle(makeEvent());
  assert.deepEqual(calls.map(c=>c[0]),['reserve','reply']);
  assert.match(calls[1][1].content,/daily/);
});
test('provider failures do not leak exceptions and release reservation',async()=>{
  const {handle,calls,logs,makeEvent}=setup({error:new Error('secret-provider-detail')});
  await handle(makeEvent());
  assert.deepEqual(calls.map(c=>c[0]),['reserve','defer','answer','edit','released']);
  assert.deepEqual(logs,['interaction_error']);
  assert.doesNotMatch(calls[3][1].content,/secret-provider-detail/);

  const fixture=setup({error:new ProviderError('timeout')});
  await fixture.handle(fixture.makeEvent());
  assert.match(fixture.calls[3][1].content,/too long/);
});
test('failed defer does not query the provider and releases reservation',async()=>{
  const {handle,calls,makeEvent}=setup();
  await handle(makeEvent({deferReply:async()=>{throw new Error('no');}}));
  assert.deepEqual(calls.map(c=>c[0]),['reserve','reply','released']);
});
test('long replies stay within Discord size cap',async()=>{
  const {handle,calls,makeEvent}=setup({answer:'x'.repeat(5000)});
  await handle(makeEvent());
  assert.ok(calls[3][1].content.length<=1800);
  assert.match(calls[3][1].content,/answer trimmed/);
});
