import { LATTICES } from './mineral-laws.js';
import {MATERIALS} from './material-data.js';
// Material properties are shared by manufacturing, work, inspection and saves.
export const TOOL_MATERIALS = Object.freeze(Object.fromEntries(Object.entries(MATERIALS).map(([id,material]) => [id,Object.freeze({name:material.name,...material.tool})])));
export const TOOL_KINDS=Object.freeze({
 mining_tool:Object.freeze({name:'mining tool',work:'mining',jobs:Object.freeze(['mine'])}),
 engineering_tool:Object.freeze({name:'engineering kit',work:'construction and maintenance',jobs:Object.freeze(['build','remove','repair','service','repairCable','removeCable','repairPipe','removePipe','repairWaterPipe','removeWaterPipe','replaceFuse'])}),
});
export const isTool=item=>!!item&&Object.hasOwn(TOOL_KINDS,item.kind);
export const toolSupports=(item,kind)=>isTool(item)&&TOOL_KINDS[item.kind].jobs.includes(kind);
// Physical input eligibility is shared by offers, arrivals, commitment and saves.
export const toolRecipeAcceptsItem=(recipe,item)=>isTool(item)&&!!(recipe?.repair ? item.condition<100 : recipe?.reclaim && item.material===recipe.material);
const recipe=(id,name,input,duration,minSkill,extra)=>({id,name,input,output:{tools:1},duration,minSkill,air:40,temperature:[5,40],...extra});
export const DEFAULT_TOOL_RECIPE='alloy_pick';
function craft(material, suffix, toolKind) {
 const lattice = LATTICES[material], id = material + '_' + suffix;
 return [id, recipe(id, lattice.name + ' ' + TOOL_KINDS[toolKind].name,
   lattice.toolInput, lattice.work, lattice.minSkill,
   {material, toolKind, temperature:lattice.temperature})];
}
function reclaim(material) {
 const lattice = LATTICES[material], id = 'reclaim_' + material + '_tool';
 const output = {alloy:1, ...MATERIALS[material].structure.extraCost};
 return [id, recipe(id, 'Reclaim a' + (material === 'alloy' ? 'n ' : ' ') + lattice.name.toLowerCase() + ' tool',
   {tools:1}, lattice.work - 8, lattice.minSkill, {reclaim:true, material, output})];
}
const materials = Object.keys(LATTICES);
export const TOOL_RECIPES = Object.freeze(Object.fromEntries([
 ...materials.map(id => craft(id, 'pick', 'mining_tool')),
 ...materials.map(id => craft(id, 'kit', 'engineering_tool')),
 ['repair_pick', recipe('repair_pick','Repair a worn tool',{tools:1,alloy:1},12,0,{repair:true})],
 ...materials.map(reclaim),
]));
