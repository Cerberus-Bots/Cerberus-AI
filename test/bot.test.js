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
  const embed=calls[3][1].embeds[0].toJSON();
  assert.equal(embed.title,'Cerberus AI | Answer');
  assert.equal(embed.color,0x36e7ce);
  assert.equal(embed.description,'answer @everyone');
  assert.match(embed.footer.text,/AI-generated/);
  assert.equal(embed.image,undefined);
  assert.equal(embed.thumbnail,undefined);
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
      assert.equal(guide.color,0x85f8ce);
      assert.match(guide.footer.text,/Opt-in AI/);
      assert.equal(guide.url,'https://cerberus-ai-b61.pages.dev/');
      assert.match(guide.description,/question is sent to the external AI provider/);
      const button=data.components[0].toJSON().components[0];
      assert.equal(button.style,ButtonStyle.Link);
      assert.equal(button.url,guide.url);
      assert.equal(button.custom_id,undefined);
      assert.deepEqual(data.allowedMentions,{parse:[],repliedUser:false});
    } else if(cmd==='status') {
      const status=calls[0][1].embeds[0].toJSON();
      assert.equal(status.title,'Cerberus AI | Status');
      assert.equal(status.color,0x85f8ce);
      assert.match(status.description,/No live provider check/);
      assert.match(status.footer.text,/Configuration only/);
      assert.deepEqual(calls[0][1].allowedMentions,{parse:[],repliedUser:false});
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
  const notice=calls[1][1].embeds[0].toJSON();
  assert.match(notice.description,/daily/);
  assert.equal(notice.color,0x849ef4);
  assert.equal(notice.title,'Cerberus AI | Notice');
  assert.equal(calls[1][1].flags,MessageFlags.Ephemeral);
});
test('provider failures do not leak exceptions and release reservation',async()=>{
  const {handle,calls,logs,makeEvent}=setup({error:new Error('secret-provider-detail')});
  await handle(makeEvent());
  assert.deepEqual(calls.map(c=>c[0]),['reserve','defer','answer','edit','released']);
  assert.deepEqual(logs,['interaction_error']);
  const notice=calls[3][1].embeds[0].toJSON();
  assert.doesNotMatch(notice.description,/secret-provider-detail/);
  assert.equal(notice.color,0x849ef4);
  assert.deepEqual(calls[3][1].allowedMentions,{parse:[],repliedUser:false});

  const fixture=setup({error:new ProviderError('timeout')});
  await fixture.handle(fixture.makeEvent());
  assert.match(fixture.calls[3][1].embeds[0].toJSON().description,/too long/);
});
test('failed defer does not query the provider and releases reservation',async()=>{
  const {handle,calls,makeEvent}=setup();
  await handle(makeEvent({deferReply:async()=>{throw new Error('no');}}));
  assert.deepEqual(calls.map(c=>c[0]),['reserve','reply','released']);
});
test('long replies stay within Discord size cap',async()=>{
  const {handle,calls,makeEvent}=setup({answer:'x'.repeat(5000)});
  await handle(makeEvent());
  const description=calls[3][1].embeds[0].toJSON().description;
  assert.ok(description.length<=1800);
  assert.match(description,/answer trimmed/);
});

test('disabled status is clearly styled without probing provider',async()=>{
  const {handle,calls,makeEvent}=setup({enabled:false});
  await handle(makeEvent({commandName:'status'}));
  assert.deepEqual(calls.map(c=>c[0]),['reply']);
  const payload=calls[0][1];
  const status=payload.embeds[0].toJSON();
  assert.equal(status.color,0x849ef4);
  assert.match(status.description,/disabled/);
  assert.equal(payload.flags,MessageFlags.Ephemeral);
  assert.equal(status.url,undefined);
});
