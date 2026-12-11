import test from 'node:test';
import assert from 'node:assert/strict';
import {labMaterials,protocolIndex,reviewMaterials,historicalRun} from '../public/lab-reference.mjs';
import {labReference,planner,samples} from '../public/views.mjs';
import {seed} from '../public/demo.mjs';

test('the source demo opens with private references unconfigured',()=>{
  assert.deepEqual(protocolIndex,[]);
  assert.equal(historicalRun,null);
  assert.match(planner(seed(),{}),/No protocol PDFs configured/);
  assert.match(labReference({sharedSection:'protocols'}),/No protocol PDFs configured/);
  assert.match(samples(seed()),/Cell culture day/);
});

test('stock records stay scoped to the chosen project',()=>{
  const materialId=labMaterials[0].id;
  const stock={manufacturer:'Fixture supplier',product:'A',formulation:'Example stock'};
  const labels=[{projectId:'p1',materialId,...stock}];
  const records=[{projectId:'p2',materialId,status:'Verified',...stock}];
  assert.equal(reviewMaterials('p1',labels,records)[0].status,'Needs SDS');
  assert.equal(reviewMaterials('p2',labels,records)[0].status,'Verified');
});
