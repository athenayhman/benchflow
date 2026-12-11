const encoder=new TextEncoder();
const xml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'');
const crcTable=Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i+=1)n=n&1?0xedb88320^(n>>>1):n>>>1;
  return n>>>0;
});
function crc32(bytes){
  let crc=0xffffffff;
  for(const byte of bytes)crc=crcTable[(crc^byte)&255]^(crc>>>8);
  return (crc^0xffffffff)>>>0;
}
function record(size,fields){
  const bytes=new Uint8Array(size), view=new DataView(bytes.buffer);
  for(const [width,offset,value] of fields){
    if(width===2)view.setUint16(offset,value,true);
    else view.setUint32(offset,value,true);
  }
  return bytes;
}
export function createWord(title,sections){
  const paragraph=(text,style='')=>`<w:p>${style?`<w:pPr><w:pStyle w:val="${style}"/></w:pPr>`:''}<w:r><w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p>`;
  const text=paragraph(title,'Title')+sections.map(([heading,body])=>paragraph(heading,'Heading1')+String(body).split(/\r?\n/).map(line=>paragraph(line)).join('')).join('');
  const files={
    '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
    '_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/_rels/document.xml.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'word/styles.xml':'<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:rPr><w:b/><w:sz w:val="48"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:spacing w:before="240" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style></w:styles>',
    'word/document.xml':`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${text}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`
  };
  const contents=[],directory=[];
  let offset=0,directorySize=0;
  for(const [path,source] of Object.entries(files)){
    const name=encoder.encode(path), body=encoder.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+source), crc=crc32(body);
    contents.push(record(30,[[4,0,0x04034b50],[2,4,20],[4,14,crc],[4,18,body.length],[4,22,body.length],[2,26,name.length]]),name,body);
    directory.push(record(46,[[4,0,0x02014b50],[2,4,20],[2,6,20],[4,16,crc],[4,20,body.length],[4,24,body.length],[2,28,name.length],[4,42,offset]]),name);
    offset+=30+name.length+body.length;directorySize+=46+name.length;
  }
  const count=Object.keys(files).length;
  const end=record(22,[[4,0,0x06054b50],[2,8,count],[2,10,count],[4,12,directorySize],[4,16,offset]]);
  return new Blob([...contents,...directory,end],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
}
export function downloadWord(title,sections){
  const url=URL.createObjectURL(createWord(title,sections));
  const link=document.createElement('a');
  link.href=url;link.download=title.replace(/[^\p{L}\p{N}_. -]/gu,'-')+'.docx';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),60_000);
}

export function downloadCsv(filename,rows){
  const encode=value=>{
    const field=String(value??'');
    const safe=/^[\s\uFEFF]*[=+@-]/.test(field)?"'"+field:field;
    return '"'+safe.replaceAll('"','""')+'"';
  };
  const csv='\uFEFF'+rows.map(row=>row.map(encode).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;link.download=filename;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),60_000);
}
