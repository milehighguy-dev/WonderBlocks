// U/V are independent multipliers of the existing uniform repeat density.
// Omitted axes remain 1 so older projects keep their original mapping.
export function textureAxes(surface){return Object.fromEntries(['uScale','vScale'].filter(key=>surface?.[key]!==undefined).map(key=>[key,surface[key]]));}
export function validTextureAxes(surface){return ['uScale','vScale'].every(key=>surface?.[key]===undefined||Number.isFinite(surface[key])&&surface[key]>=.1&&surface[key]<=8);}
export function hasSurfacePatch(patch){return ['preset','scale','uScale','vScale'].some(key=>patch[key]!==undefined);}
export function surfaceSettings(surface){return {preset:surface?.preset??'plain',scale:surface?.scale??1,...textureAxes(surface)};}
export function patchSurface(surface,patch){return {...surface,...surfaceSettings({...surface,...patch})};}
