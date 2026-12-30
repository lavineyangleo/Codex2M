// Conservative, explainable topic cues; no model call during page rendering.
const cues:Record<string,string[]>={
'信息科学':['人工智能','机器学习','大语言模型','智能体','知识图谱','计算机','算法','神经网络','检索增强','自然语言','软件','数据挖掘','计算视觉'],
'医学':['临床','患者','疾病','治疗','诊断','医学','癌症','肿瘤','药物','医院','睡眠健康','公共卫生'],
'生命科学':['生命科学','生物学','基因','蛋白','细胞','微生物','遗传','生态','生物多样性','转录','酶'],
'化学':['化学','催化','有机合成','化合物','分子反应','电化学','化学键','光催化'],
'材料科学':['材料','纳米','半导体','合金','晶体','聚合物','钙钛矿','复合材料'],
'工程科学':['工程','机械','机器人','建筑','制造','控制系统','电力','能源','交通','土木'],
'地球科学':['地球','地质','气候','海洋','大气','地震','地理','遥感','水文'],
'数学':['数学','定理','拓扑','几何','微分方程','数论','概率论','数学证明'],
'物理':['物理','量子','粒子','光学','引力','凝聚态','天体','超导'],
'心理学':['心理','认知','情绪','人格','心理健康','心理学','行为实验']
};
export type ArticleContext={title?:string;subtitle?:string;tags?:string[]};
export function articleFields(context:ArticleContext,body:string):string[]{
 const header=[context.title||'',context.subtitle||'',...(context.tags||[])].join(' ').toLowerCase();
 const text=body.toLowerCase();
 const ranked=Object.entries(cues).map(([field,terms])=>({field,score:terms.reduce((sum,t)=>sum+(header.includes(t)?5:0)+(text.includes(t)?1:0),0)})).filter(x=>x.score>=4).sort((a,b)=>b.score-a.score);
 if(!ranked.length)return [];
 const top=ranked[0];
 return ranked.filter((x,i)=>i===0 || x.score>=Math.max(6,top.score*.65)).slice(0,2).map(x=>x.field);
}
