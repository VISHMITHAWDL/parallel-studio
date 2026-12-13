import test from 'node:test';import assert from 'node:assert/strict';import {kappa,validateAnnotation} from './src/domain.js';
test('identical nonempty categories agree',()=>{const a={x:{errors:[{category:'Addition'}]}};assert.equal(kappa(['x'],a,a),1)});test('all negative undefined',()=>assert.equal(kappa(['x'],{},{}),null));test('omission source only',()=>{const p={source:'abc',target:'def'};const e={category:'Omission',severity:'Major',spans:[{side:'source',start:0,end:1,text:'a'}]};assert.doesNotThrow(()=>validateAnnotation(p,{status:'annotated',errors:[e]}));assert.throws(()=>validateAnnotation(p,{status:'annotated',errors:[e,e]}));});

import {evaluationMetrics} from './src/domain.js';
import {strict as check} from 'node:assert';
import {test as metricTest} from 'node:test';
metricTest('evaluation metrics partition all eligible pairs and reflect adjudication',()=>{const pairs=[{id:'1',dataset:'A'},{id:'2',dataset:'A'},{id:'3',dataset:'B'}];const records={'1':{status:'pass'},'2':{status:'flagged'},excluded:{status:'pass'}};let m=evaluationMetrics(pairs,records);check.deepEqual(m.overall,{total:3,finished:1,uncertain:1,remaining:1});records['2']={status:'annotated',adjudicated:true};m=evaluationMetrics(pairs,records);check.equal(m.rows[0].finished,2);check.equal(m.overall.uncertain,0);check.equal(m.rows[3].total,0);});
import {categoryFromFilename,categories} from './src/domain.js';
test('filename variants and distinct untranslated category',()=>{const names=['Addition','Do_not_Translate_Errors','Fluency','Locale_Convention','Mistranslation','Omission','Over_Translation','Real-world_Knowledge','Source_Error','Style','Terminology','Undertranslation','Untranslated','Wrong_Language'];const mapped=names.map(n=>categoryFromFilename(n+'_filtered_pairs.csv'));assert.equal(new Set(mapped).size,14);assert.ok(mapped.every(c=>categories.includes(c)));assert.equal(categoryFromFilename('04_untranslated_combined.csv'),'Untranslated');assert.equal(categoryFromFilename('05_do_not_translate_error_combined.csv'),'Do not translate');assert.equal(categoryFromFilename('random.csv'),null);});

import {defaultSeverity,defaultSeverityByCategory,severity} from './src/domain.js';
test('all categories have expected severity defaults',()=>{assert.deepEqual(Object.keys(defaultSeverityByCategory).sort(),[...categories].sort()); for(const c of ['Wrong language','Real world knowledge','Untranslated'])assert.equal(defaultSeverity(c),'Critical');for(const c of ['Addition','Omission','Mistranslation','Do not translate','Over-translation','Under-translation','Terminology errors'])assert.equal(defaultSeverity(c),'Major');for(const c of ['Fluency errors','Style errors','Locale convention errors','Source errors'])assert.equal(defaultSeverity(c),'Minor');assert.equal(categories.length,14);});
test('manual severity override is rejected',()=>{const p={source:'abc',target:'def'};assert.throws(()=>validateAnnotation(p,{status:'annotated',errors:[{category:'Mistranslation',severity:'Critical',spans:[{side:'target',start:0,end:1,text:'d'}]}]}));});

test('retired category is rejected for imports and new annotations',()=>{
 assert.equal(categoryFromFilename('Other_error_types.csv'),null);
 assert.equal(categories.includes('Other error types'),false);
 assert.throws(()=>validateAnnotation({source:'abc',target:'def'},{status:'annotated',errors:[{category:'Other error types',severity:'Minor',spans:[{side:'target',start:0,end:1,text:'d'}]}]}),/Invalid error/);
});
