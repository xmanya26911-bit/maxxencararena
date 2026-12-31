// Budgets expressed in world space. Only pixel density responds to frame
// time: the view of a hillside must not change when the GPU gets busy.
function preset(label,scale,pixels,mirror,probe,air,shadow,density,ahead,back,forest,crown,limbs,stone,verge,snow=0,ao=1,cascade=1){
  const road=Math.ceil(ahead/80)
  const rear=Math.ceil(back/80)
  const sight=Math.round(ahead*.908)
  return Object.freeze({label,scale,pixels,mirror,probe,air,shadow,density,ahead,back,forest,crown,limbs,stone,verge,road,rear,sight,snow,ao,cascade})
}
export const profiles=Object.freeze([
  //             size  pixel cap  road  cube air   sun   near    road rear wood 3D  forks rock plant  snow ao casc
  preset('Auto',    0,    2100000, 0,     256,0,    0,     .87,    930,467, 734, 57,17.5,174,  1.07, 0, 1, 1),
  preset('LOW',     .74,  1630000, .344,  192,.72,  1280,  .68,    774,420, 568, 43,13.2,127,   .81, .25, 0, 1),
  preset('MEDIUM',  .935, 2350000, .487,  256,.935, 1792,  .935,   935,467, 754, 64,18.3,188,  1.16, .45, 1, 1),
  preset('HIGH',    1,    4020000, .64,   320,1,    2304,  1.,    1088,520, 924, 81,23.5,226,  1.37, .65, 1, 2),
  preset('ULTRA',   1.17, 6720000, .875,  512,1.28, 3840,  1.38,  1310,650,1235,126,37.5,336,  1.83, .82, 1, 2),
  preset('CINEMATIC',1.26,7800000, .92,   576,1.42, 4096,  1.52,  1360,680,1270,142,43.0,380,  2.02, .94, 1, 3),
  preset('4K',      1.35, 8294400, .94,   608,1.46, 4608,  1.58,  1390,710,1300,152,46.0,404,  2.12, .98, 1, 3),
  preset('8K',      2.0, 33177600, 1.0,   640,1.5,  5120,  1.66,  1410,730,1330,166,50.0,430,  2.25, 1, 1, 3)
])
export const qualityNames=profiles.map(q=>q.label)
export function pixelBudget(index,adaptive,parked,dynamic=index===0){
  const view=profiles[index]||profiles[0]
  const ceiling=view.scale||1
  const driving=dynamic&&!parked
  const scale=driving?Math.min(ceiling,adaptive):ceiling
  let mirrorScale=view.mirror||(scale>.93?.463:.354)
  if(parked&&index!==1)mirrorScale=Math.max(mirrorScale,.712)
  // A wet road only samples the low frequencies of the reflection.
  // Scale this pass separately while protecting the finest preset at rest.
  if(driving&&scale<1)mirrorScale=Math.min(mirrorScale,.219+scale*.363)
  return {view,scale,mirrorScale,driving}
}

// Automatically picks an appropriate starting quality index from device hardware
// capabilities (GPU string, cores, memory, DPR, touch). Returns index 0 (Auto)
// for unknown/mobile devices so adaptive resolution stays smooth.
export function detectHardwareProfile({renderer='',memory=4,cores=4,dpr=1,coarse=false,width=1280,height=720}={}){
  const gpu=String(renderer||'').toLowerCase()
  const highGpu=/rtx\s*(30|40|50)|rx\s*6|rx\s*7|rx\s*9|arc\s*a|apple\s*m[234]|pro\s*max|pro\s*ultra/.test(gpu)
  const midGpu=/rtx\s*20|gtx\s*16|gtx\s*10|rx\s*5|radeon\s*graphics|apple\s*m1|dew|iris\s*xe/.test(gpu)
  const isFlagship=highGpu&&(memory>=8||cores>=12)&&!coarse
  if(isFlagship)return dpr>=1.5&&width>=1920?5:4 // CINEMATIC or ULTRA
  if((midGpu&&!coarse&&memory>=8)||(cores>=12&&memory>=8&&!coarse))return 3 // HIGH
  if(coarse||memory<=4)return 2 // MEDIUM
  return width*height>1500000?3:2
}

// Limit the offscreen buffers on high-DPI handsets, independently of photo export.
export function renderPixelCap(view,handheld){
  if(handheld&&view===profiles[0])return 1280000
  if(handheld&&view===profiles[1])return 960000
  return view.pixels
}

// Preserve automatic scaling when a dense display is already pixel-capped.
// Fixed oversampling stops at the GPU budget even on a large monitor.
export function screenScale(width,height,dpr,scale,maxPixels){
  const limit=Math.sqrt(maxPixels/(width*height))
  return Math.min(dpr*scale,limit*Math.min(1,scale))
}

// World placement, coverage and lens are independent of off-screen buffers.
// The light can cover 76 m with a 30 mm texel while the moving view is
// sub-HD. Changes are amortized at the next complete shadow publication.
export function effectPlan(view,scale,adaptive,exportPixels=0){
  const driven=adaptive&&!exportPixels
  const air=view.air||scale
  const detail=driven?Math.min(air,.545+scale*.471):air
  const atlas=driven&&scale<.88?Math.min(view.shadow,scale<.673?2560:3072):view.shadow
  const paint=driven&&scale<.896?Math.min(view.probe,scale<.673?224:288):view.probe
  return {detail,atlas,paint}
}

// A puddle projects a fixed patch of the world. Distance and rotation
// invalidate that projection ahead of the normal multi-frame cadence.
// Refresh one face of the body probe on a different frame. A shadow
// refresh can borrow the spare slot, unless motion forces a refresh.
export function reflectionSchedule(frame,skip,moving,busy,roadTravel,headingChange,paintTravel,roadAge,paintAge){
  if(!moving)return (Number(!skip||frame%2===0||roadTravel>1.636||headingChange>.072))|
    (Number(paintTravel>.38&&(!skip||frame%2===1||paintTravel>1.795))<<1)
  const road=roadTravel>3.1||headingChange>.052||roadAge>=4||roadAge>=3&&!busy
  const paint=paintTravel>3.77||paintTravel>.62&&(paintAge>=4||paintAge>=2&&!road&&!busy)
  return Number(road)|(Number(paint)<<1)
}
