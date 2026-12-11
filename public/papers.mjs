export const paperSources={
  pubmed:'PubMed',
  acs:'ACS Publications',
  crossref:'Other journals (Crossref)'
};

function plain(value) {
  const text=String(value||'');
  if(typeof DOMParser==='undefined')return text.replace(/<[^>]*>/g,'');
  const doc=new DOMParser().parseFromString('<textarea>'+text.replace(/<[^>]*>/g,'')+'</textarea>','text/html');
  return doc.querySelector('textarea').value;
}

function doiLink(doi) {
  return /^10\.\d{4,9}\/\S+$/.test(doi||'')
    ? 'https://doi.org/'+doi.split('/').map(encodeURIComponent).join('/')
    : '';
}

async function getJson(url,signal) {
  const response=await fetch(url,{signal});
  if(!response.ok)throw new Error('Search returned '+response.status);
  return response.json();
}

export async function searchPapers(source,query,year,signal=AbortSignal.timeout(12000)) {
  if(source==='pubmed') {
    const api='https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';
    const params=new URLSearchParams({db:'pubmed',term:query,retmode:'json',retmax:'10',tool:'BenchFlow'});
    if(year){params.set('datetype','pdat');params.set('mindate',year);params.set('maxdate',year);}
    const match=await getJson(api+'esearch.fcgi?'+params,signal);
    const ids=(match.esearchresult?.idlist||[]).filter(id=>/^\d+$/.test(id));
    if(!ids.length)return [];
    const items=await getJson(api+'esummary.fcgi?'+new URLSearchParams({db:'pubmed',id:ids.join(','),retmode:'json',tool:'BenchFlow'}),signal);
    return ids.map(id=>{
      const paper=items.result?.[id];
      if(!paper?.title)return null;
      return {title:plain(paper.title),authors:(paper.authors||[]).slice(0,5).map(author=>author.name).join(', '),
        journal:plain(paper.fulljournalname||paper.source),year:paper.pubdate?.match(/\b\d{4}\b/)?.[0],
        source:'PubMed',url:'https://pubmed.ncbi.nlm.nih.gov/'+id+'/',
        publisherUrl:doiLink(paper.articleids?.find(item=>item.idtype==='doi')?.value)};
    }).filter(Boolean);
  }
  const base=source==='acs'?'https://api.crossref.org/prefixes/10.1021/works':'https://api.crossref.org/works';
  const params=new URLSearchParams({query,rows:'10',select:'DOI,title,author,container-title,published',filter:'type:journal-article'});
  if(year)params.set('filter',params.get('filter')+',from-pub-date:'+year+'-01-01,until-pub-date:'+year+'-12-31');
  const result=await getJson(base+'?'+params,signal);
  return (result.message?.items||[]).map(paper=>{
    const url=doiLink(paper.DOI);
    if(!url||!paper.title?.[0])return null;
    return {title:plain(paper.title[0]),authors:(paper.author||[]).slice(0,5).map(author=>[author.given,author.family].filter(Boolean).join(' ')).join(', '),
      journal:plain(paper['container-title']?.[0]),year:paper.published?.['date-parts']?.[0]?.[0],
      source:source==='acs'?'ACS Publications':'Crossref',url};
  }).filter(Boolean);
}

export const paperCitation=paper=>[paper.authors,paper.year,paper.journal,paper.source].filter(Boolean).join(' · ');
