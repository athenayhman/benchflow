import {day} from './model.mjs';
const t = (id,projectId,title,offset,time,type,extra={}) => ({id,projectId,title,date:day(offset),time,type,done:false,...extra});
export const actors = {
  student:{name:'Student 1',initials:'S1',label:'Student researcher',id:'student-1',role:'student',projectId:'p1'},
  studentTwo:{name:'Student 2',initials:'S2',label:'Student researcher',id:'student-2',role:'student',projectId:'p3'},
  mentor:{name:'Lab Mentor',initials:'LM',label:'Lab mentor',id:'mentor',role:'mentor'},
  admin:{name:'Lab Administrator',initials:'LA',label:'Lab administrator',id:'admin',role:'admin'}
};
export const demoCultureRoster = Object.values(actors)
  .filter(actor=>actor.role==='student')
  .map(({projectId,id,name})=>({projectId,studentId:id,name}));
export const suppliers = [
  ['MilliporeSigma','https://www.sigmaaldrich.com/US/en/sds'],
  ['Thermo Fisher Scientific','https://www.thermofisher.com/us/en/home/technical-resources/sds.html'],
  ['Fisher Scientific','https://www.fishersci.com/us/en/catalog/search/sdshome.html']
];
export function seed() {
  return {
    projects:[
      {id:'p1',title:'Molecular Research Project',description:'Organize a fictional comparison of published research and archived observations.',status:'Active',color:'teal',label:'Biotechnology',stage:'Day 4 of 8'},
      {id:'p2',title:'Protein Expression Study',description:'Coordinate documentation reviews and shared instrument time.',status:'Active',color:'violet',label:'Molecular biology',stage:'Day 2 of 6'},
      {id:'p3',title:'Cell Biology Project',description:'Track archived records and review responsibilities for a fictional study.',status:'Active',color:'blue',label:'Cell biology',stage:'Day 6 of 10'}
    ],
    tasks:[
      t('culture-demo-addition','p1','Check the culture record',0,'09:30','Cell culture',{sampleId:'s3'}),
      t('t1','p3','Add the scheduled feed',0,'09:00','Cell culture',{sampleId:'s2'}),
      t('t2','p1','Review sample collection records',0,'11:30','Experiment',{notes:'Review the archived collection register for sample identifiers and missing timestamps.',sampleId:'s1'}),
      t('t3','p2','Prepare materials checklist',0,'14:00','Preparation',{notes:'Confirm the materials list and note which items need mentor confirmation.'}),
      t('t4','p1','Confirm SDS for project inventory',-1,'16:00','Safety',{notes:'Check product identifiers and submit the matching manufacturer documentation.'}),
      t('t5','p3','Confirm tomorrow’s coverage',1,'10:30','Preparation'),
      t('t6','p2','Check documentation with mentor',2,'13:00','Review',{dependsOn:'t3'}),
      t('t7','p1','Review archived project notes',0,'08:15','Review',{done:true})
    ],
    protocols:[{id:'culture-demo-plan',projectId:'p3',title:'Fictional culture schedule',status:'Approved',start:day(-2),milestones:[{title:'Add the scheduled feed',offset:2,line:1}]},{id:'r1',projectId:'p1',title:'Study coordination plan',status:'Submitted',source:'Day 1: Confirm project materials checklist\nDay 2: Review sample labels and missing metadata\nDay 3: Review documentation with mentor',start:day(1),sequence:true,milestones:[{title:'Confirm project materials checklist',offset:0,line:1},{title:'Review sample labels and missing metadata',offset:1,line:2},{title:'Review documentation with mentor',offset:2,line:3}],feedback:''}],
    reservations:[
      {id:'b1',projectId:'p2',equipment:'Microplate reader',date:day(1),start:'10:00',end:'11:00'},
      {id:'b2',projectId:'p1',equipment:'Shared imaging station',date:day(3),start:'13:00',end:'14:30'}
    ],
    documents:[
      {id:'d1',projectId:'p1',title:'Targeted Therapy Research Plan',kind:'Plan',status:'Draft',sections:{'Research question':'How can findings from published studies be compared using a consistent set of criteria?','Hypothesis':'Studies that report comparison groups will allow more direct comparisons across sources.'},revisions:[]},
      {id:'d2',projectId:'p2',title:'Protein Expression Research Report',kind:'Report',status:'Draft',sections:{},revisions:[]}
    ],
    sds:[
      {id:'h1',projectId:'p1',title:'Sodium chloride',manufacturer:'MilliporeSigma',cas:'7647-14-5',product:'S7653',formulation:'Solid',url:'https://www.sigmaaldrich.com/US/en/sds/sigma/s7653',revision:'',status:'Needs review'},
      {id:'h2',projectId:'p2',title:'Ethanol',manufacturer:'MilliporeSigma',cas:'64-17-5',product:'E7023',formulation:'Check bottle label',url:'https://www.sigmaaldrich.com/US/en/sds/sigma/e7023',revision:'',status:'Needs review'}
    ],
    samples:[
      {id:'s3',projectId:'p1',title:'Demo culture',identifier:'BF-TT-006',location:'Incubator A',status:'In progress',owner:actors.student.name,ownerUserId:actors.student.id,backup:actors.studentTwo.name,cultureStart:day(-5),cultureAdditions:{5:'Check the culture record'}},
      {id:'s1',projectId:'p1',title:'Archived comparison set',identifier:'BF-TT-004',location:'Archive shelf B',status:'Record review',owner:actors.student.name,ownerUserId:actors.student.id,backup:actors.studentTwo.name},
      {id:'s2',projectId:'p3',title:'Culture monitoring record',identifier:'BF-CC-012',location:'Fictional incubator A',status:'In progress',owner:actors.studentTwo.name,ownerUserId:actors.studentTwo.id,backup:actors.student.name,cultureStart:day(-2),cultureProtocolId:'culture-demo-plan'}
    ],
    deadlines:[
      {id:'e1',projectId:'p1',title:'Research plan review',date:day(2),kind:'Mentor review'},
      {id:'e2',projectId:'p1',title:'Science fair abstract',date:day(5),kind:'Competition'},
      {id:'e3',projectId:'p2',title:'Lab progress check-in',date:day(8),kind:'Lab milestone'}
    ],
    expenses:[
      {id:'x1',projectId:'p1',title:'Shared instrument service',category:'Maintenance',amount:420,date:day(-8)},
      {id:'x2',projectId:'p2',title:'General lab consumables',category:'Consumables',amount:165,date:day(-3)}
    ],
    feedback:[{id:'f1',projectId:'p1',title:'Confirm comparison criteria before Friday’s check-in.',author:actors.mentor.name,date:day(0)}],
    comments:[], order_requests:[], review_readings:[], material_labels:[], literature:[], budget:[{id:'bg1',projectId:'p1',amount:5000}], handoffs:[]
  };
}
