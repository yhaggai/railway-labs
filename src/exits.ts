// © OpenStreetMap contributors, ODbL 1.0. Overpass 2027-01-01.
// node[railway=subway_entrance](32.04,34.75,32.12,34.89);
// Nearby roads from places.gz are landmarks, not official exit names.
export const exits:[station:number,ref:string,lat:number,lon:number,node:number,street:string][]=[
  // OSM pedestrian passage stairs, ways 1206887616, 1206887621 and 1547139810.
  // These are descriptive directions, not signed exit letters.
  [36322, "דרום", 32.0913074, 34.8660305, 11183367841, "ז׳בוטינסקי"],
  [36322, "צפון", 32.0919097, 34.8660945, 11183367848, "ז׳בוטינסקי"],
  [36322, "מערב", 32.0918247, 34.8656796, 14072136474, "ז׳בוטינסקי"],
  [20701, "", 32.0586566, 34.7635974, 10053571806, "אליפלט"],
  [20703, "A", 32.0634408, 34.7757164, 10050458132, "יהודה הלוי"],
  [20703, "B", 32.0623668, 34.7748369, 10050458134, "מקוה ישראל"],
  [20703, "C", 32.0621559, 34.7737254, 10050458135, "יהודה הלוי"],
  [20705, "A", 32.0660186, 34.7831964, 10214535499, "לינקולן"],
  [20705, "B", 32.0655206, 34.7835245, 10214535498, "מנחם בגין"],
  [20705, "C", 32.0644319, 34.782289, 9966468856, "ישראל טל"],
  [20707, "A", 32.0704428, 34.7882319, 10050458127, "הארבעה"],
  [20707, "B", 32.0706562, 34.7891551, 10050458126, "מנחם בגין"],
  [20707, "C", 32.0693247, 34.7879504, 10050458129, "מנחם בגין"],
  [20707, "D", 32.0695314, 34.7873749, 10050458128, "החשמונאים"],
  [20709, "A", 32.0773943, 34.7921882, 10050458125, "מנחם בגין"],
  [20709, "B", 32.077406, 34.7929187, 10050458124, "מנחם בגין"],
  [20709, "C", 32.0756245, 34.791818, 10053571761, "מנחם בגין"],
  [20711, "A", 32.0815587, 34.7966672, 10050458123, "על פרשת דרכים"],
  [20711, "B", 32.0816187, 34.7957418, 10050458122, "על פרשת דרכים"],
  [20713, "A", 32.0831054, 34.8036762, 11137006766, "זאב ז'בוטינסקי"],
  [20713, "B", 32.0827522, 34.8027276, 11137006767, "זאב ז'בוטינסקי"],
  [20713, "C", 32.0831388, 34.8027693, 11137006765, "זאב ז'בוטינסקי"],
  [20715, "A", 32.0877242, 34.8133699, 11137006770, "זאב ז'בוטינסקי"],
  [20715, "B", 32.0867521, 34.8122718, 11137006769, "זאב ז'בוטינסקי"],
  [20715, "C", 32.0869427, 34.8121419, 11137006768, "זאב ז'בוטינסקי"],
  [20717, "A", 32.0910378, 34.8244138, 11137006772, "זאב ז'בוטינסקי"],
  [20717, "B", 32.091177, 34.8231999, 11137006771, "זאב ז'בוטינסקי"],
  [20719, "A", 32.0925709, 34.838708, 12030753521, "זאב ז'בוטינסקי"],
  [20719, "B", 32.0928459, 34.8381622, 12030753520, "זאב ז'בוטינסקי"],
  [20724, "A", 32.0986955, 34.8459532, 11139918273, ""],
  [20724, "B", 32.0992478, 34.846192, 11139918272, ""],
];

// Exit symbols transcribed from the operator's local area maps.
// An absent symbol is not proof that a facility is unavailable.
export const stationMaps:Record<number,string>={
  20724:'https://assets.dankal.co.il/wp/wp-content/uploads/2023/10/22090022/1697566217_אם_המושבות_מרכז_תחנה.pdf',
  20719:'https://assets.dankal.co.il/wp/wp-content/uploads/2023/10/22095224/1697776476_אהרונוביץ_מרכז_תחנה.pdf',
  20717:'https://assets.dankal.co.il/wp/wp-content/uploads/2023/10/22095928/1697891118_בן_גוריון_מרכז_תחנה.pdf',
  20715:'https://assets.dankal.co.il/wp/wp-content/uploads/2023/10/22102513/1697579239_ביאליק_מרכז_תחנה.pdf',
  20713:'https://assets.dankal.co.il/wp/wp-content/uploads/2023/10/22102731/1697783013_אבא_הלל_מרכז_תחנה.pdf',
  20711:'https://assets.dankal.co.il/wp/wp-content/uploads/2023/10/22102949/1697891089_ארלוזורוב_מרכז_תחנה.pdf',
  20709:'https://assets.dankal.co.il/wp/wp-content/uploads/2023/10/22103202/1697687258_שאול_המלך_מרכז_תחנה.pdf',
  20707:'https://assets.dankal.co.il/wp/wp-content/uploads/2023/10/22103328/1697576054_יהודית_מרכז_תחנה.pdf',
  20705:'https://assets.dankal.co.il/wp/wp-content/uploads/2023/10/22103450/1697573827_קרליבך_מרכז_תחנה.pdf',
  20703:'https://assets.dankal.co.il/wp/wp-content/uploads/2023/10/22103635/1697728408_אלנבי_מרכז_תחנה.pdf',
  20701:'https://assets.dankal.co.il/wp/wp-content/uploads/2023/10/22103808/1697564977_אליפלט_מרכז.pdf',
};
export const facilityLabels={stairs:'מדרגות',escalator:'מדרגות נעות',lift:'מעלית'};
export type Facility=keyof typeof facilityLabels;
const stairs:readonly Facility[]=['stairs'];
const moving:readonly Facility[]=['stairs','escalator'];
const all:readonly Facility[]=['stairs','escalator','lift'];
// Only show pictograms that appear beside that specific letter on the map.
const access:Record<number,Record<string,readonly Facility[]>>={
  36322:{דרום:stairs,צפון:['stairs','lift'],מערב:stairs},
  20703:{A:moving,B:all,C:moving},20705:{A:all,B:all,C:all},
  20707:{A:all,B:moving,C:moving,D:moving},20709:{A:all,B:moving},
  20711:{A:all,B:all},20713:{A:moving,B:moving,C:all},
  20715:{A:moving,B:stairs,C:all},20717:{A:all,B:all},
  20719:{A:all,B:all},20724:{A:all,B:all}
};
export function exitFacilities(station:number,ref:string):readonly Facility[]{
  return access[station]?.[ref]??[];
}
export function facilities(station:number,ref:string){
  if(station===20701)return 'מעלית בתחנה · אין פירוט לפי פתח';
  if(station===20709&&ref==='C')return 'אין מידע על הפתח במפת המפעיל';
  const items=exitFacilities(station,ref);
  if(station===36322&&items===stairs)return 'מדרגות';
  if(items===stairs)return 'מסומנות מדרגות רגילות בלבד';
  return items.map(item=>facilityLabels[item]).join(' · ')||'אין מידע';
}
export const googleExit=(lat:number,lon:number)=>
  'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(lat+','+lon);

// Destination summaries keyed by station and signed exit, from Tevel Metro's station pages.
const destinations:Record<number,[string,Record<string,string>]>={
  36322:['בילינסון',{דרום:'בית החולים בילינסון · פונים מזרחה לאורך ז׳בוטינסקי כ־130 מ׳ עד לשער הולכי הרגל',צפון:'הקניון הגדול · בצד הצפוני של ז׳בוטינסקי',מערב:'תחנות האוטובוס בצד הקניון'}],
  20701:['אליפלט',{'':'בסביבת התחנה · פארק המסילה, מתחם התחנה ונווה צדק'}],
  20703:['אלנבי',{A:'יהודה הלוי, רמח״ל ושדרות רוטשילד',B:'מקווה ישראל וגן החשמל',C:'אלנבי, לילינבלום ונחלת בנימין'}],
  20705:['קרליבך',{A:'לינקולן וקניון TLV',B:'יצחק שדה, ביטוח לאומי, מגדלי רובינשטיין ואקרו · שירות דנקל ומשטרה בקומת הכרטוס',C:'מנחם בגין דרומה, מגדלי סונול ולוינשטיין'}],
  20707:['יהודית',{A:'הארבעה, שרונה וקריית הממשלה',B:'בגין צפונה, שדרות יהודית וגשר יצחק נבון',C:'רחוב המסגר',D:'החשמונאים וקניון TLV'}],
  20709:['שאול המלך',{A:'שדרות שאול המלך, הקריה, בית משפט השלום ואיכילוב',B:'בגין צפונה, מידטאון, עזריאלי ורכבת השלום'}],
  20711:['ארלוזורוב',{A:'רכבת סבידור מרכז ומסוף 2000',B:'על פרשת דרכים ומנחם בגין'}],
  20713:['אבא הלל',{A:'דרך אבא הלל ומגדל משה אביב',B:'ארלוזורוב ומכללת שנקר',C:'ז׳בוטינסקי, בית אבגד ובורסת היהלומים'}],
  20715:['ביאליק',{A:'ז׳בוטינסקי מזרחה ורחוב התקווה',B:'ביאליק דרומה, קניון ביאליק, מרכז העיר וכיכר רמב״ם',C:'ביאליק צפונה ודרך ז׳בוטינסקי'}],
  20717:['בן גוריון',{A:'ז׳בוטינסקי מזרחה ורבי עקיבא',B:'ז׳בוטינסקי מערבה, בן גוריון, מכון מור, משרד הרישוי, רשות המסים, בית המשפט המקומי, השלישות ומגדלי ב.ס.ר'}],
  20719:['אהרונוביץ',{A:'ז׳בוטינסקי מזרחה ואהרונוביץ׳, משרד הפנים, טרם ומגדלי שקל',B:'ז׳בוטינסקי מערבה, אוסישקין וצומת גהה'}],
  20724:['גשר אם המושבות',{A:'בני ברק',B:'אזור התעשייה קריית אריה בפתח תקווה'}]
};
// OSM node 4169324780 on the hospital boundary and the mall POI.
// OSM elevator node 4039120971 beside the north staircase.
export const mallLift={lat:32.0920227,lon:34.8662734};
export const beilinsonLandmarks=[
  {name:'בילינסון · שער הולכי רגל',lat:32.0912555,lon:34.8674214},
  {name:'הקניון הגדול',lat:32.0933199,lon:34.8655119},
  {name:'בית החולים בילינסון',lat:32.09016,lon:34.8676}
];
export const stationPage=(id:number)=>'https://www.tevelmetro.co.il/stations/'+destinations[id][0].replaceAll(' ','-')+'/';
export const destination=(id:number,ref:string)=>destinations[id]?.[1][ref]??'אין תיאור רשמי ליציאה זו';
export const exitHint=(id:number,ref:string)=>[
  destinations[id][0]+(ref?' · יציאה '+ref:''),
  destination(id,ref),exitFacilities(id,ref).length?facilities(id,ref):'הולכי רגל · '+facilities(id,ref)
].join('\n');

// OSM ways 1206887615, 1206887617, 1126588072 and 528226071, in Leaflet order.
type LatLon=[number,number];
const stairFeet:Record<string,LatLon>={
  דרום:[32.091296,34.8661603],
  צפון:[32.0919968,34.8662568],
  מערב:[32.091802,34.8659545]
};
export const stairways=exits.filter(([id])=>id===36322).map(([,ref,lat,lon])=>({
  ref,top:[lat,lon] as LatLon,foot:stairFeet[ref]
}));
const [south,north,west]=stairways;
const junction:LatLon=[32.0917768,34.8662259];
export const passagePaths:LatLon[][]=[
  [south.top,south.foot,[32.0914393,34.8661795],[32.0916086,34.8662023],junction,north.foot,north.top],
  [west.top,west.foot,junction]
];
const [gate]=beilinsonLandmarks;
export const hospitalWalk:LatLon[]=[
  south.top,[32.0913121,34.8659768],[32.091411,34.8659899],
  [32.0913819,34.8663422],[32.0913776,34.8663946],[32.091371,34.8664741],
  [32.0913009,34.8674249],[gate.lat,gate.lon]
];

// Building footprints © OpenStreetMap contributors (ODbL), in latitude/longitude order.
export const stationBuildings:{color:string;outline:LatLon[]}[]=[
  // way 499039704
  {color:'#8244b2',outline:[
    [32.0940873,34.8656067],[32.0940281,34.8662579],[32.0926738,34.8660864],
    [32.0926642,34.8661918],[32.0923527,34.8661524],[32.0923763,34.8658928],
    [32.0923988,34.8656448],[32.092485,34.8646972],[32.0931293,34.8647788],
    [32.0931123,34.8649761],[32.0930665,34.8654767],
  ]},
  // way 177451854
  {color:'#006a93',outline:[
    [32.0898137,34.8670656],[32.0897394,34.8675352],[32.0897907,34.8675431],
    [32.0897817,34.8675858],[32.0899998,34.8676397],[32.0900071,34.8675988],
    [32.0901043,34.8675968],[32.0901221,34.8671097],[32.0901311,34.8669332],
    [32.0901861,34.8669174],[32.0904465,34.8669582],[32.0904725,34.8667868],
    [32.0905906,34.8668297],[32.0906497,34.866878],[32.0906851,34.8669955],
    [32.0907987,34.8670133],[32.0908592,34.8670242],[32.0908315,34.8678811],
    [32.0901816,34.8678167],[32.0901225,34.8685195],[32.0897726,34.868498],
    [32.0895773,34.8684588],[32.0895505,34.8686287],[32.0894275,34.8686015],
    [32.0894687,34.8683408],[32.0894364,34.8683336],[32.0894822,34.8680442],
    [32.0895104,34.8678658],[32.0895291,34.8677479],[32.0895565,34.8675745],
    [32.0895751,34.867457],[32.0896035,34.8672776],[32.089643,34.8670279],
  ]},
];
