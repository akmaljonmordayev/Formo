import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { handleUpdate } from '../src/handlers';
import { T } from '../src/i18n';
import { mainMenu } from '../src/wallet';
import { chooseLang, fakeDeps, photoUpdate, textUpdate } from './helpers';

type Reply = { keyboard: { text: string }[][] };

describe('bot menyusi (balans va to‘ldirish olib tashlangan)', () => {
  it('menyuda faqat buyurtmalar, til, yordam va raqam yuborish bor (balans va to‘ldirish yo‘q)', () => {
    for (const lang of ['uz', 'ru', 'en'] as const) {
      const menu = mainMenu(lang) as Reply;
      const labels = menu.keyboard.flat().map((button) => button.text);
      assert.ok(labels.includes(T[lang].menu.orders));
      assert.ok(labels.includes(T[lang].menu.language));
      assert.ok(labels.includes(T[lang].menu.help));
      assert.ok(labels.every((label) => !/balans|баланс|balance|to‘ldir|пополн|top.?up/i.test(label)));
    }
  });

  it('/balance, /topup va eski ilova havolasi balans yoki to‘ldirish ochmaydi', async () => {
    const { deps, backend, sent } = fakeDeps();
    chooseLang(deps, 'uz');
    await handleUpdate(textUpdate('/balance'), deps);
    await handleUpdate(textUpdate('/topup'), deps);
    await handleUpdate(textUpdate('/start topup'), deps);
    assert.equal(backend.calls.some((call) => /balance|topup|receipt/i.test(call.name)), false);
    assert.equal(sent.some((item) => /balansingiz|qancha summaga|summa tanlang/i.test(item.text)), false);
  });

  it('chek rasmi balansga pul qo‘shmaydi', async () => {
    const { deps, backend, sent } = fakeDeps();
    chooseLang(deps, 'uz');
    await handleUpdate(photoUpdate(['small_file_id_000', 'large_file_id_111']), deps);
    assert.equal(backend.calls.some((call) => /balance|topup|receipt/i.test(call.name)), false);
    assert.match(sent[0].text, /tugmalardan|menyu/i);
  });

  it('setup-profile buyruqlari va tavsifida balans/to‘ldirish yo‘q', () => {
    const { PROFILE } = require('../../scripts/setup-profile.js') as {
      PROFILE: Record<string, { short: string; description: string; commands: Record<string, string> }>;
    };
    for (const lang of ['uz', 'ru', 'en']) {
      const p = PROFILE[lang];
      assert.ok(p, lang);
      assert.ok(p.short.length <= 120, `${lang} short length`);
      assert.equal('balance' in p.commands, false);
      assert.equal('topup' in p.commands, false);
      assert.doesNotMatch(p.short, /balans|баланс|balance|to‘ldir|пополн|top.?up/i);
      assert.doesNotMatch(p.description, /balans|баланс|balance|to‘ldir|пополн|top.?up/i);
    }
  });
});
