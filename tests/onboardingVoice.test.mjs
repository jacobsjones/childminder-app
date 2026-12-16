// Turning what someone says into first-run answers. No device needed:
// run with `npm run test:onboarding`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spokenName, spokenFirstName, spokenText, spokenRate, spokenChoice, spokenYesNo } from '../lib/onboarding/voice.js';

test('names drop the lead-in and are capitalised', () => {
    assert.equal(spokenName('my name is sam jones'), 'Sam Jones');
    assert.equal(spokenName("I'm Sam."), 'Sam');
    assert.equal(spokenName('call me Sam'), 'Sam');
    assert.equal(spokenName('it’s Mary-Ann'), 'Mary-Ann');
    assert.equal(spokenName('Sam'), 'Sam');
    assert.equal(spokenName('  '), '');
});

test('a child’s name keeps only the first name', () => {
    assert.equal(spokenFirstName('her name is ruby'), 'Ruby');
    assert.equal(spokenFirstName('His name is Leo Smith'), 'Leo');
    assert.equal(spokenFirstName('Ruby'), 'Ruby');
    assert.equal(spokenFirstName('it is ruby'), 'Ruby');
});

test('free text loses only a lead-in and the final full stop', () => {
    assert.equal(spokenText('it’s called Little Acorns Childcare.'), 'Little Acorns Childcare');
    assert.equal(spokenText('Sunshine Childminding'), 'Sunshine Childminding');
});

test('rates come out in pounds, however iOS writes them', () => {
    assert.equal(spokenRate('£6.50'), 6.5);
    assert.equal(spokenRate('6.50'), 6.5);
    assert.equal(spokenRate('£6.50 an hour'), 6.5);
    assert.equal(spokenRate('6 pounds 50'), 6.5);
    assert.equal(spokenRate('6 pounds fifty'), 6.5);
    assert.equal(spokenRate('six pounds fifty'), 6.5);
    assert.equal(spokenRate('six fifty'), 6.5);
    assert.equal(spokenRate('Seven pounds'), 7);
    assert.equal(spokenRate('£7'), 7);
    assert.equal(spokenRate('twelve pounds twenty five'), 12.25);
    assert.equal(spokenRate('6 pounds 5'), 6.05);
    assert.equal(spokenRate('it’s about 8 pounds an hour'), 8);
    assert.equal(spokenRate('ten'), 10);
});

test('rates it can’t read are null', () => {
    assert.equal(spokenRate('not sure'), null);
    assert.equal(spokenRate(''), null);
    assert.equal(spokenRate('£150'), null);
});

test('roles match on their key word', () => {
    const options = ['registered', 'nanny', 'assistant', 'other'];
    assert.equal(spokenChoice('I’m a registered childminder', options), 'registered');
    assert.equal(spokenChoice('childminder', options), 'registered');
    assert.equal(spokenChoice('a nanny', options), 'nanny');
    assert.equal(spokenChoice('I’m an assistant', options), 'assistant');
    assert.equal(spokenChoice('something else', options), 'other');
    assert.equal(spokenChoice('banana', options), null);
});

test('yes and no, in the ways people say them', () => {
    for (const yes of ['yes', 'Yeah please', 'sure', 'yes remind me', 'OK']) assert.equal(spokenYesNo(yes), true, yes);
    for (const no of ['no', 'not now', 'No thanks', 'nope', 'maybe later']) assert.equal(spokenYesNo(no), false, no);
    assert.equal(spokenYesNo('hmm'), null);
});
