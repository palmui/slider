import test from 'node:test'
import assert from 'node:assert/strict'
import { sliderBounds, snapSliderValue, trackBounds, trackIndex, trackValue, trackPositions, thumbBounds } from '../dist/index.js'
test('normalizes invalid and degenerate bounds', () => {
  assert.deepEqual(sliderBounds(NaN,Infinity,-1),{min:0,max:100,step:1})
  assert.deepEqual(sliderBounds(8,2,0),{min:8,max:8,step:1})
  const grid=trackBounds(4,4,1)
  assert.equal(trackValue(0,grid),4)
  assert.equal(trackIndex(10,grid),0)
})
test('fractional steps and partial end round trip, including zero index', () => {
  const grid=trackBounds(0,1,.3)
  assert.deepEqual(Array.from({length:grid.last+1},(_,i)=>trackValue(i,grid)),[0,.3,.6,.9,1])
  assert.equal(trackIndex(.95,grid),grid.last)
  assert.equal(snapSliderValue(.1+.2,sliderBounds(0,1,.1)),.3)
  assert.equal(trackValue(0,trackBounds(-1,1,.1)),-1)
  assert.throws(()=>trackValue(-1,grid),RangeError)
  assert.throws(()=>trackValue(.5,grid),RangeError)
})
test('multiple thumbs maintain feasible separation and regular-step limits', () => {
  const grid=trackBounds(0,10,3)
  assert.deepEqual(trackPositions([10,0],grid,1),[0,4])
  assert.deepEqual(thumbBounds([0,4],0,grid,1),{min:0,max:2})
  assert.deepEqual(trackPositions([10,10,10],grid,1),[1,2,4])
  assert.throws(()=>trackPositions([0,1,2],grid,3),RangeError)
})
test('track index and value round trip for ordinary decimal grids', () => {
  for (const [min,max,step] of [[0,100,1],[-1,1,.1],[.2,1.3,.17],[0,1,.001]]) {
    const grid=trackBounds(min,max,step)
    for(let i=0;i<=grid.last;i++) assert.equal(trackIndex(trackValue(i,grid),grid),i)
  }
})

test('track grids stay strictly ordered at extreme magnitudes and subnormal scales',()=>{
  for(const [min,max,step] of [
    [1e16,1e16+8,1], [1e16,1e16+8,2], [-1e16-8,-1e16,1],
    [0,Number.MAX_VALUE,Number.MIN_VALUE],[-8e307,8e307,1e-300],
    [0,1e-320,Number.MIN_VALUE],[-1e-300,1e-300,1e-319],
    [1e-10,1e-10+1e-24,1e-30],[0,1,1e-30],[0,Number.MIN_VALUE,Number.MIN_VALUE],
  ]){
    const grid=trackBounds(min,max,step)
    assert.ok(Number.isSafeInteger(grid.last), JSON.stringify(grid))
    assert.ok(Number.isSafeInteger(grid.regularSteps))
    assert.equal(trackValue(0,grid),min);assert.equal(trackValue(grid.last,grid),max)
    const indices=new Set([0,grid.last])
    for(const i of [1,2,Math.floor(grid.last/2),grid.last-2,grid.last-1]){
      if(i>=0&&i<=grid.last)indices.add(i)
    }
    for(const i of indices){
      const value=trackValue(i,grid)
      assert.equal(trackIndex(value,grid),i,JSON.stringify({grid,i,value}))
      if(i<grid.last)assert.ok(trackValue(i+1,grid)>value,JSON.stringify({grid,i,value}))
    }
  }
  const aligned=trackBounds(1e16,1e16+8,2)
  assert.deepEqual(Array.from({length:aligned.last+1},(_,i)=>trackValue(i,aligned)),[1e16,1e16+2,1e16+4,1e16+6,1e16+8])
})
test('decimal count and endpoint ties are exact on small and shifted grids',()=>{
  for(let seed=1;seed<200;seed++){
    const min=(seed-100)/100,step=(seed%13+1)/1000,max=min+(seed%37+1)/100
    const grid=trackBounds(min,max,step)
    for(let i=0;i<=grid.last;i++){
      const value=trackValue(i,grid)
      assert.equal(trackIndex(value,grid),i)
      if(i<grid.last)assert.ok(trackValue(i+1,grid)>value)
    }
  }
  assert.equal(trackIndex(.95,trackBounds(0,1,.3)),4)
})
