import { SHOP } from "./shop-data.js";
const hm=s=>{const [h,m]=s.split(":").map(Number);return h*60+m;};
export function readShop(){return {demo:true,notice:"Demo peer with synthetic hours. Not a real business.",shop:SHOP.id,name:SHOP.name,errand:SHOP.errand,lat:SHOP.lat,lon:SHOP.lon,
 openMinute:hm(SHOP.open),closeMinute:hm(SHOP.close),pickupDeadlineMinute:hm(SHOP.pickupDeadline),serviceMinutes:SHOP.serviceMinutes,
 hours:SHOP.open+"-"+SHOP.close,pickupDeadline:SHOP.pickupDeadline,items:SHOP.items};}
export const def=(extra={})=>({name:"get_shop_state",description:"Read this shop's opening hours, pickup deadline, minutes needed at the counter, location and items. Values are minutes since midnight. Changes nothing. Call before answering about hours or planning a visit.",effect:"read",inputSchema:{type:"object",properties:{},additionalProperties:false},execute:readShop,...extra});
export function registerActions(actions){actions.register(def({availability:"bridge",callerOrigins:["*"]}));}
