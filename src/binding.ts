import { listenFormReset } from '@palmui/core'
import { createTrackLayout, trackThumbHit } from './track-dom.js'
import { clampNumber } from '@palmui/forms/number'
import { sliderBounds, snapSliderValue, trackBounds, trackIndex, trackValue, trackPositions, thumbBounds } from './range.js'

interface BaseOptions<T> {
  readonly min?: number
  readonly max?: number
  readonly step?: number
  readonly disabled?: boolean
  readonly readonly?: boolean
  readonly onInput?: (value:T)=>void
  readonly onCommit?: (value:T)=>void
}
export interface SliderBinding<T>{
  readonly value:T
  setValue(value:T):void
  setDisabled(value:boolean):void
  setReadonly(value:boolean):void
  destroy():void
}
function rtl(element:Element){return element.ownerDocument.defaultView?.getComputedStyle(element).direction==='rtl'}
function attr(element:Element,name:string,value:string){if(element.getAttribute(name)!==value)element.setAttribute(name,value)}
function text(element:HTMLElement,value:string){if(element.textContent!==value)element.textContent=value}
function style(element:HTMLElement,name:string,value:string){if(element.style.getPropertyValue(name)!==value)element.style.setProperty(name,value)}
function ariaReadonly(input:HTMLInputElement,value:boolean){if(value)attr(input,'aria-readonly','true');else input.removeAttribute('aria-readonly')}
function listen<K extends keyof HTMLElementEventMap>(element:HTMLElement,type:K,handler:(event:HTMLElementEventMap[K])=>void,cleanups:(()=>void)[]){
  element.addEventListener(type,handler);cleanups.push(()=>element.removeEventListener(type,handler))
}
const sliderRoots=new WeakSet<HTMLElement>()
const sliderInputs=new WeakSet<HTMLInputElement>()
function claimSlider(root:HTMLElement,inputs:readonly HTMLInputElement[]){
  if(sliderRoots.has(root)||inputs.some(input=>sliderInputs.has(input)))throw new Error('Slider already mounted')
  sliderRoots.add(root);for(const input of inputs)sliderInputs.add(input)
  return ()=>{sliderRoots.delete(root);for(const input of inputs)sliderInputs.delete(input)}
}
const isValueKey=(key:string)=>['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(key)
export interface ElasticSliderOptions extends BaseOptions<number>{
  readonly value?:number
  readonly format?: (value:number)=>string
}
/** Bind the original elastic markup, with an accessible native range and pointer gesture ownership. */
export function mountElasticSlider(root:HTMLElement,input:HTMLInputElement,options:ElasticSliderOptions={}):SliderBinding<number>{
  if(input.type!=='range'||!root.contains(input))throw new TypeError('Expected native range inside slider root')
  const bounds=sliderBounds(options.min??0,options.max??100,options.step??1)
  let value=snapSliderValue(options.value??input.valueAsNumber,bounds)
  const initial=value
  let disabled=options.disabled??input.disabled,readonly=options.readonly??false,destroyed=false,revision=0,resetRevision=0
  const locked=()=>disabled||readonly||input.matches(':disabled')
  const output=root.querySelector<HTMLElement>('.palm-ui-slider__value')
  let gesture:{id:number;x:number;y:number;ratio:number;left:number;width:number;direction:1|-1;moved:boolean;changed:boolean}|undefined
  const cleanups:(()=>void)[]=[]
  function progress(){return bounds.max>bounds.min?(value-bounds.min)/(bounds.max-bounds.min):0}
  let renderRevision=0,formatting=0
  function render(){
    if(destroyed)return false
    const ticket=++renderRevision,current=String(value)
    // Resolve application formatting before writing the presentation. A
    // nested binding update owns its render; a retired binding owns none.
    let formatted:string,failed=false,cause:unknown
    formatting++
    try{formatted=options.format?.(value)??current}
    catch(error){failed=true;cause=error;formatted=current}
    finally{formatting--}
    if(destroyed||ticket!==renderRevision){if(failed)throw cause;return false}
    const min=String(bounds.min),max=String(bounds.max),step=String(bounds.step)
    if(input.min!==min)input.min=min
    if(input.max!==max)input.max=max
    if(input.step!==step)input.step=step
    if(input.value!==current)input.value=current
    if(input.disabled!==disabled){
      input.disabled=disabled
      // A native blur can publish a newer render or retire this binding.
      if(destroyed||ticket!==renderRevision){if(failed)throw cause;return false}
    }
    ariaReadonly(input,readonly)
    root.toggleAttribute('data-disabled',disabled);root.toggleAttribute('data-readonly',readonly)
    style(root,'--palm-slider-progress',`${progress()*100}%`)
    if(output)text(output,formatted)
    if(options.format)attr(input,'aria-valuetext',formatted)
    // Keep native values and the numeric presentation coherent on failure.
    // The original exception remains visible to the caller.
    if(failed){cancel();throw cause}
    return true
  }
  function update(next:number,notify=true,reconcile=true){
    const normalized=snapSliderValue(next,bounds),changed=value!==normalized
    // Native input is a discrete action; pointer movement is not. A changed
    // discrete action owns its commit and supersedes any captured drag.
    const discrete=notify&&reconcile
    if(changed){
      resetRevision++
      if(discrete){revision++;if(gesture)cancel()}
    }
    const before=revision
    value=normalized
    if((changed||reconcile)&&!render())return changed
    try{if(changed&&notify)options.onInput?.(normalized)}
    catch(error){if(gesture)cancel();throw error}
    // Consumer callbacks can lock the containing fieldset without changing our revision.
    if(locked()&&gesture)cancel()
    if(changed&&discrete&&!destroyed&&!locked()&&before===revision)commit(value)
    return changed
  }
  function commit(value:number){
    try{options.onCommit?.(value)}catch(error){if(gesture)cancel();throw error}
  }
  function seek(ratio:number){return update(bounds.min+clampNumber(ratio,0,1)*(bounds.max-bounds.min),true,false)}
  function cancel(){
    const drag=gesture;gesture=undefined
    root.removeAttribute('data-pressed');root.style.setProperty('--palm-slider-stretch','0px')
    if(drag&&root.hasPointerCapture(drag.id))root.releasePointerCapture(drag.id)
  }
  function start(event:PointerEvent){
    if(destroyed||locked()||gesture||!event.isPrimary||event.button!==0||event.defaultPrevented)return
    const rect=root.getBoundingClientRect();if(rect.width<=0)return
    const ticket=revision
    event.preventDefault();input.focus({preventScroll:true})
    if(destroyed||locked()||gesture||ticket!==revision)return
    try{root.setPointerCapture(event.pointerId)}catch{return}
    gesture={id:event.pointerId,x:event.clientX,y:event.clientY,ratio:progress(),left:rect.left,width:rect.width,direction:rtl(root)?-1:1,moved:false,changed:false}
    root.setAttribute('data-pressed','')
  }
  function move(event:PointerEvent){
    const drag=gesture;if(!drag||drag.id!==event.pointerId)return
    if(locked()){cancel();return}
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y
    if(!drag.moved){if(Math.max(Math.abs(dx),Math.abs(dy))<3)return;if(Math.abs(dy)>Math.abs(dx)){cancel();return}drag.moved=true}
    const ratio=drag.ratio+dx/drag.width*drag.direction
    const excess=(ratio-clampNumber(ratio,0,1))*drag.width*drag.direction
    style(root,'--palm-slider-stretch',`${6*excess/(Math.abs(excess)+24)}px`)
    drag.changed=seek(ratio)||drag.changed
  }
  function finish(event:PointerEvent){
    const drag=gesture;if(!drag||drag.id!==event.pointerId)return
    if(event.type==='pointerup'){
      if(locked()){cancel();return}
      const dx=event.clientX-drag.x,dy=event.clientY-drag.y
      if(drag.moved||(Math.abs(dx)>=3&&Math.abs(dx)>=Math.abs(dy))){
        drag.changed=seek(drag.ratio+dx/drag.width*drag.direction)||drag.changed
      }else if(Math.max(Math.abs(dx),Math.abs(dy))<3){
        const ratio=(event.clientX-drag.left)/drag.width
        drag.changed=seek(drag.direction===1?ratio:1-ratio)||drag.changed
      }
      if(gesture!==drag)return
      const changed=drag.changed;cancel()
      if(changed&&!destroyed&&!locked())commit(value)
    }else cancel()
  }
  const release=claimSlider(root,[input])
  function destroy(){if(destroyed)return;destroyed=true;try{cancel()}finally{try{for(const dispose of cleanups)dispose()}finally{release()}}}
  try{
  // Claim ownership before formatting, but do not expose an interactive
  // binding until its initial presentation has been rendered successfully.
  render()
  listen(root,'pointerdown',start,cleanups);listen(root,'pointermove',move,cleanups)
  for(const type of ['pointerup','pointercancel','lostpointercapture'] as const)listen(root,type,finish,cleanups)
  listen(input,'input',()=>{if(locked()){render();return}update(input.valueAsNumber)},cleanups)
  listen(input,'keydown',event=>{if(locked()&&isValueKey(event.key))event.preventDefault()},cleanups)
  cleanups.push(listenFormReset(input,{capture(){
    const ticket=resetRevision
    return ()=>{if(ticket===resetRevision){revision++;cancel();update(initial,false)}else render()}
  }}))
  }catch(error){destroy();throw error}
  return {get value(){return value},setValue(next){if(!destroyed){const normalized=snapSliderValue(next,bounds);resetRevision++;if(normalized!==value){revision++;cancel();update(normalized,false)}else if(!formatting)render()}},setDisabled(next){if(!destroyed&&next!==disabled){revision++;cancel();disabled=next;render()}},setReadonly(next){if(!destroyed&&next!==readonly){revision++;cancel();readonly=next;render()}},destroy}
}

export interface TrackThumb {readonly element:HTMLElement;readonly input:HTMLInputElement}
export interface TrackSliderElements {readonly root:HTMLElement;readonly axis:HTMLElement;readonly rail:HTMLElement;readonly thumbs:readonly TrackThumb[]}
export interface TrackSliderOptions extends BaseOptions<readonly number[]>{
  readonly values?:readonly number[]
  readonly minStepsBetweenThumbs?:number
  readonly orientation?:'horizontal'|'vertical'
  readonly inverted?:boolean
  readonly format?:(value:number)=>string
  readonly formatSummary?:(values:readonly number[])=>string
}
/** The number and identity of thumbs are fixed for the lifetime of a binding. */
export function mountTrackSlider(elements:TrackSliderElements,options:TrackSliderOptions={}):SliderBinding<readonly number[]>{
  const {root,axis,rail}=elements,thumbs=[...elements.thumbs]
  if(!root.contains(axis)||!axis.contains(rail)||!thumbs.length||new Set(thumbs.map(t=>t.input)).size!==thumbs.length||new Set(thumbs.map(t=>t.element)).size!==thumbs.length||thumbs.some(t=>t.input.type!=='range'||!rail.contains(t.element)||!t.element.contains(t.input)))throw new TypeError('Invalid track slider markup')
  if(thumbs.some(t=>t.input.form!==thumbs[0]!.input.form))throw new TypeError('Track thumbs must share one form owner')
  const bounds=trackBounds(options.min??0,options.max??100,options.step??1)
  const requested=Number.isFinite(options.minStepsBetweenThumbs)?Math.max(0,Math.floor(options.minStepsBetweenThumbs!)):0
  const gap=thumbs.length>1?Math.min(requested,Math.floor(bounds.regularSteps/(thumbs.length-1))):0
  function normalize(values:readonly number[]){if(values.length!==thumbs.length)throw new RangeError('Track slider thumb count cannot change');return trackPositions(values,bounds,gap)}
  let positions=normalize(options.values??thumbs.map(t=>t.input.valueAsNumber))
  const initial=[...positions]
  const orientation=options.orientation??'horizontal',inverted=options.inverted??false
  const allDisabled=thumbs.every(t=>t.input.disabled)
  let disabled=options.disabled??allDisabled,readonly=options.readonly??false,destroyed=false,revision=0,resetRevision=0
  const unavailable=(index:number)=>thumbs[index]!.input.matches(':disabled')
  const locked=(index?:number)=>disabled||readonly||(index===undefined?thumbs.every(t=>t.input.matches(':disabled')):unavailable(index))
  // All-disabled markup initializes the binding-wide switch. In a mixed
  // track, only undo disabled attributes the binding itself added.
  const managed=new Set<HTMLInputElement|HTMLButtonElement>()
  if(allDisabled)for(const {input} of thumbs)managed.add(input)
  function syncDisabled(control:HTMLInputElement|HTMLButtonElement,next:boolean){
    if(next){
      if(control.disabled)return
      managed.add(control)
    }else if(!managed.delete(control))return
    control.disabled=next
  }
  const cleanups:(()=>void)[]=[]
  const layout=createTrackLayout(axis,rail)
  cleanups.push(layout.destroy)
  const summary=root.querySelector<HTMLElement>('.palm-ui-slider-track__summary')
  const marks=[...rail.querySelectorAll<HTMLElement>('[data-slider-mark]')].flatMap(element=>{
    const raw=element.getAttribute('data-slider-mark')?.trim()
    if(!raw)return []
    const value=Number(raw)
    return Number.isFinite(value)&&value>=bounds.min&&value<=bounds.max?[{element,value}]:[]
  })
  const values=()=>positions.map(index=>trackValue(index,bounds))
  const format=(value:number)=>options.format?.(value)??String(value)
  const position=(value:number)=>{const ratio=bounds.max>bounds.min?(value-bounds.min)/(bounds.max-bounds.min):0;return(inverted?1-ratio:ratio)*100}
  let gesture:{id:number;index:number;x:number;y:number;offset:number;measure:(e:PointerEvent)=>number;moved:boolean;changed:boolean}|undefined
  let renderRevision=0,formatting=0
  function render(){
    if(destroyed)return false
    const ticket=++renderRevision,current=values()
    let formatted:string[]=[]
    let summaryText:string|undefined,failed=false,cause:unknown
    formatting++
    try{
      for(const value of current){
        formatted.push(format(value))
        if(destroyed||ticket!==renderRevision)return false
      }
      // A caller receives a separate snapshot, not the array used to render
      // the native controls and their constraints.
      if(summary)summaryText=options.formatSummary?.([...current])??formatted.join(' – ')
    }catch(error){
      failed=true;cause=error
      formatted=current.map(String)
      summaryText=formatted.join(' – ')
    }finally{formatting--}
    if(destroyed||ticket!==renderRevision){if(failed)throw cause;return false}
    root.toggleAttribute('data-disabled',disabled);root.toggleAttribute('data-readonly',readonly)
    attr(root,'data-orientation',orientation)
    const start=position(thumbs.length>1?current[0]!:bounds.min),end=position(current.at(-1)!)
    style(rail,'--palm-slider-track-start',`${Math.min(start,end)}%`)
    style(rail,'--palm-slider-track-length',`${Math.abs(start-end)}%`)
    for(const [index,{element,input}] of thumbs.entries()){
      const limit=thumbBounds(positions,index,bounds,gap)
      const min=String(trackValue(limit.min,bounds)),max=String(trackValue(limit.max,bounds)),value=String(current[index])
      if(input.min!==min)input.min=min
      if(input.max!==max)input.max=max
      if(input.step!=='any')input.step='any'
      if(input.value!==value)input.value=value
      syncDisabled(input,disabled)
      // A native blur can publish a newer render or retire this binding.
      if(destroyed||ticket!==renderRevision){if(failed)throw cause;return false}
      ariaReadonly(input,readonly);attr(input,'aria-orientation',orientation);attr(input,'aria-valuemin',min);attr(input,'aria-valuemax',max);attr(input,'aria-valuetext',formatted[index]!)
      style(element,'--palm-slider-track-position',`${position(current[index]!)}%`)
      element.toggleAttribute('data-active',gesture?.index===index)
      const bubble=element.querySelector<HTMLElement>('.palm-ui-slider-track__bubble')
      if(bubble)text(bubble,formatted[index]!)
    }
    for(const {element,value} of marks){
      style(element,'--palm-slider-track-position',`${position(value)}%`)
      element.toggleAttribute('data-in-range',value>=(thumbs.length>1?current[0]!:bounds.min)&&value<=current.at(-1)!)
      if(element.tagName==='BUTTON'){
        syncDisabled(element as HTMLButtonElement,disabled||readonly)
        if(destroyed||ticket!==renderRevision){if(failed)throw cause;return false}
      }
    }
    if(summary&&summaryText!==undefined)text(summary,summaryText)
    layout.refresh()
    if(failed){cancel();throw cause}
    return true
  }
  function constrain(index:number,target:number){const limit=thumbBounds(positions,index,bounds,gap);return clampNumber(target,limit.min,limit.max)}
  function nearest(value:number){
    const target=trackIndex(value,bounds)
    return positions.reduce((best,p,index)=>{
      if(unavailable(index))return best
      if(best===-1)return index
      const distance=Math.abs(trackValue(p,bounds)-value),old=Math.abs(trackValue(positions[best]!,bounds)-value)
      return distance<old||(distance===old&&Math.abs(constrain(index,target)-target)<Math.abs(constrain(best,target)-target))?index:best
    },-1)
  }
  function update(index:number,target:number,commit=true){
    if(destroyed||positions[index]===undefined||locked(index))return false
    const next=constrain(index,target)
    if(next===positions[index])return false
    // A changed keyboard, native input or mark action supersedes a drag.
    // Reentrant discrete updates must not publish the older action's commit.
    if(commit){revision++;if(gesture)cancel()}
    const before=revision
    resetRevision++;positions[index]=next
    if(!render())return true
    try{options.onInput?.(values())}
    catch(error){if(gesture)cancel();throw error}
    // Reconcile inherited form locks immediately, including during a captured drag.
    if(gesture&&locked(gesture.index))cancel()
    if(commit&&!destroyed&&!locked(index)&&before===revision)publishCommit(values())
    return true
  }
  function publishCommit(value:readonly number[]){
    try{options.onCommit?.(value)}catch(error){if(gesture)cancel();throw error}
  }
  function cancel(){
    const drag=gesture;gesture=undefined
    for(const {element} of thumbs)element.removeAttribute('data-active')
    if(drag&&axis.hasPointerCapture(drag.id))axis.releasePointerCapture(drag.id)
  }
  function start(event:PointerEvent){
    if(destroyed||locked()||gesture||!event.isPrimary||event.button!==0||event.defaultPrevented||(event.target as Element).closest('button'))return
    const rect=rail.getBoundingClientRect(),vertical=orientation==='vertical',reverse=!vertical&&rtl(axis),size=vertical?rect.height:rect.width
    if(size<=0)return
    const measure=(e:PointerEvent)=>{const ratio=(vertical?rect.bottom-e.clientY:reverse?rect.right-e.clientX:e.clientX-rect.left)/size;return inverted?1-ratio:ratio}
    const ratio=measure(event)
    const hit=trackThumbHit(thumbs.map(t=>t.element),event)
    const index=hit>=0?hit:nearest(bounds.min+clampNumber(ratio,0,1)*(bounds.max-bounds.min))
    if(index<0||locked(index))return
    const offset=hit>=0&&bounds.max>bounds.min?(trackValue(positions[index]!,bounds)-bounds.min)/(bounds.max-bounds.min)-ratio:0
    const ticket=revision
    event.preventDefault();thumbs[index]!.input.focus({preventScroll:true})
    if(destroyed||locked(index)||gesture||ticket!==revision)return
    try{axis.setPointerCapture(event.pointerId)}catch{return}
    gesture={id:event.pointerId,index,x:event.clientX,y:event.clientY,offset,measure,moved:false,changed:false}
    render()
  }
  function seek(event:PointerEvent,drag:NonNullable<typeof gesture>){const ratio=clampNumber(drag.measure(event)+drag.offset,0,1);drag.changed=update(drag.index,trackIndex(bounds.min+ratio*(bounds.max-bounds.min),bounds),false)||drag.changed}
  function move(event:PointerEvent){
    const drag=gesture;if(!drag||drag.id!==event.pointerId)return
    if(locked(drag.index)){cancel();return}
    if(!drag.moved){const x=Math.abs(event.clientX-drag.x),y=Math.abs(event.clientY-drag.y);if(Math.max(x,y)<3)return;if(orientation==='vertical'?x>y:y>x){cancel();return}drag.moved=true}
    seek(event,drag)
  }
  function finish(event:PointerEvent){
    const drag=gesture;if(!drag||drag.id!==event.pointerId)return
    if(event.type==='pointerup'){
      if(locked(drag.index)){cancel();return}
      const x=Math.abs(event.clientX-drag.x),y=Math.abs(event.clientY-drag.y)
      if(!drag.moved&&Math.max(x,y)>=3&&(orientation==='vertical'?x>y:y>x)){cancel();return}
      seek(event,drag)
      if(gesture!==drag)return
      const changed=drag.changed;cancel();if(changed&&!destroyed&&!locked(drag.index))publishCommit(values())
    }else cancel()
  }
  const release=claimSlider(root,thumbs.map(thumb=>thumb.input))
  function destroy(){if(destroyed)return;destroyed=true;try{cancel()}finally{try{for(const dispose of cleanups)dispose()}finally{release()}}}
  try{
  // Release temporary locks before a synchronous remount, including on blur.
  cleanups.push(()=>{for(const control of managed)if(!allDisabled||control.tagName==='BUTTON')control.disabled=false})
  // As with the elastic binding, initial application formatting must not
  // enter an input handler before the first render has finished.
  render()
  listen(axis,'pointerdown',start,cleanups);listen(axis,'pointermove',move,cleanups)
  for(const type of ['pointerup','pointercancel','lostpointercapture'] as const)listen(axis,type,finish,cleanups)
  for(const [index,{input}] of thumbs.entries()){
    listen(input,'keydown',event=>{
      if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||!isValueKey(event.key))return
      event.preventDefault();const current=positions[index]!,stride=(event.shiftKey?10:1)*(inverted?-1:1),horizontal=orientation==='horizontal'&&rtl(axis)?-1:1
      const targets:Record<string,number>={ArrowRight:current+stride*horizontal,ArrowLeft:current-stride*horizontal,ArrowUp:current+stride,ArrowDown:current-stride,Home:0,End:bounds.last,PageUp:current+10,PageDown:current-10}
      const next=targets[event.key];if(next!==undefined)update(index,next)
    },cleanups)
    listen(input,'input',()=>{if(!update(index,trackIndex(input.valueAsNumber,bounds)))render()},cleanups)
  }
  for(const {element,value} of marks)if(element.tagName==='BUTTON'){
    (element as HTMLButtonElement).type='button';listen(element,'click',event=>{
      if(event.defaultPrevented||locked()||element.matches(':disabled'))return
      const ticket=revision,index=nearest(value)
      if(index<0)return
      thumbs[index]!.input.focus({preventScroll:true})
      // Focus handlers can change the authoritative value or disable this mark.
      if(ticket!==revision||element.matches(':disabled'))return
      update(index,trackIndex(value,bounds))
    },cleanups)
  }
  cleanups.push(listenFormReset(thumbs[0]!.input,{capture(){
    const ticket=resetRevision
    return ()=>{if(ticket===resetRevision){revision++;cancel();positions=[...initial]}render()}
  }}))
  }catch(error){destroy();throw error}
  return {get value(){return values()},setValue(next){if(!destroyed){const normalized=normalize(next);resetRevision++;if(normalized.some((position,i)=>position!==positions[i])){revision++;cancel();positions=normalized;render()}else if(!formatting)render()}},setDisabled(next){if(!destroyed&&next!==disabled){revision++;cancel();disabled=next;render()}},setReadonly(next){if(!destroyed&&next!==readonly){revision++;cancel();readonly=next;render()}},destroy}
}
