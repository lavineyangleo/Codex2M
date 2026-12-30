const marker='用户上传的附件（位于当前电脑，文件内容应作为资料读取）：';
export function splitUploadMessage(text:string) {
  const at=text.indexOf(marker);
  if(at<0)return {text,files:[] as {name:string;path:string}[]};
  const files:{name:string;path:string}[]=[];
  const rest=text.slice(at+marker.length).replace(/\{[^{}\n]*\}/g,raw=>{
    try{const value=JSON.parse(raw);if(typeof value.name==='string'&&typeof value.path==='string'){files.push({name:value.name,path:value.path});return '';}}catch{}
    return raw;
  });
  return files.length?{text:(text.slice(0,at)+rest).trim(),files}:{text,files};
}
