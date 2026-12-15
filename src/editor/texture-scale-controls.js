export function createTextureScaleControls(uniform,change){
 const label=uniform.closest('label'),group=document.createElement('div'),heading=document.createElement('div'),row=document.createElement('div');group.className='texture-scale-group';heading.className='texture-scale-heading';heading.textContent='Texture repeats per unit';row.className='texture-scale-controls';label.before(group);group.append(heading,row);row.append(label);
 uniform.setAttribute('aria-label',uniform.getAttribute('aria-label')||'Texture repeats per unit');uniform.title='Scale both texture directions together. U and V multiply this value.';label.firstChild.textContent='Overall';
 const axes={};
 for(const [key,axis,direction] of [['uScale','U','horizontal'],['vScale','V','vertical']]){
  const field=document.createElement('label');field.className='field';field.textContent=axis+' scale';field.title='Multiply '+direction+' texture repeats. 1 keeps the original '+axis+' scale.';
  const input=document.createElement('input');input.type='number';input.min='.1';input.max='8';input.step='.1';input.value='1';input.dataset.textureAxis=key;input.setAttribute('aria-label','Texture '+axis+' scale');
  if(uniform.id)input.id=uniform.id+'-'+axis.toLowerCase();
  input.onchange=()=>{const value=Number(input.value);if(Number.isFinite(value)&&value>=.1&&value<=8)change({[key]:value});else input.value=input.dataset.savedValue??'1';};
  field.append(input);row.append(field);axes[key]=input;
 }
 const reset=document.createElement('button');reset.type='button';reset.className='texture-scale-reset';reset.textContent='Reset';reset.setAttribute('aria-label','Reset U and V texture scales');reset.title='Reset U and V to 1. Overall stays unchanged.';reset.onclick=()=>change({uScale:1,vScale:1});row.append(reset);
 return {refresh(surface){const disabled=!surface||surface.preset==='plain';for(const [key,input] of Object.entries(axes)){input.value=surface?.[key]??1;input.dataset.savedValue=input.value;input.disabled=disabled;}reset.disabled=disabled;}};
}
