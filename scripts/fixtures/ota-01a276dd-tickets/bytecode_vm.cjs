// Restricted audit interpreter: executes extracted instructions, not a rewritten formula.
// It is not Hermes. Unknown instructions/type masks fail explicitly.
'use strict';
const fs=require('fs'),path=require('path');
const programs=JSON.parse(fs.readFileSync(path.join(__dirname,'programs.json'),'utf8'));
function execute(fid,args=[],parents=[],opts={}) {
  const code=programs[fid]?.ops;
  if(!code)throw Error('No program '+fid);
  const byAddress=new Map(code.map((x,i)=>[x.address,i])),r=[];
  for(const [k,value] of Object.entries(opts.initialRegs||{}))r[+k]=value;
  const trace=[];
  for(let pc=opts.start===undefined?0:byAddress.get(opts.start),steps=0;pc<code.length;pc++) {
    if(++steps>20000)throw Error('Instruction limit '+fid);
    const x=code[pc],a=x.args.map(v=>v.value),v=i=>r[a[i]],set=value=>r[a[0]]=value;
    if(x.address===opts.stop)return r[opts.resultReg];
    let jump=false,op=x.op.replace(/Long$/,'');
    if(opts.trace)trace.push({pc:x.address,op:x.op});
    if(op==='CreateFunctionEnvironment'||op==='CreateTopLevelEnvironment')set([]);
    else if(op==='CreateClosure') { const env=v(1), fid=a[2]; set((...args)=>execute(fid,args,[env,...parents])); }
    else if(op==='LoadParam')set(args[a[1]-1]);
    else if(op==='LoadConstUndefined')set(undefined);
    else if(op==='LoadConstNull')set(null);
    else if(op==='LoadConstTrue')set(true);
    else if(op==='LoadConstFalse')set(false);
    else if(op==='LoadConstZero')set(0);
    else if(['LoadConstUInt8','LoadConstInt','LoadConstDouble'].includes(op))set(a[1]);
    else if(op.startsWith('LoadConstString'))set(x.literal);
    else if(op==='GetParentEnvironment')set(parents[a[1]]);
    else if(op.startsWith('LoadFromEnvironment'))set(v(1)?.[a[2]]);
    else if(op==='GetGlobalObject')set(globalThis);
    else if(op==='Mov')set(v(1));
    else if(['GetById','GetByIdShort','TryGetById'].includes(op))set(v(1)[x.literal]);
    else if(op==='GetByIndex')set(v(1)[a[2]]);
    else if(op==='GetByVal')set(v(1)[v(2)]);
    else if(op==='PutByValStrict')v(0)[v(1)]=v(2);
    else if(op==='NewObject')set({});
    else if(op.startsWith('NewObjectWithBuffer'))set(structuredClone(x.literal));
    else if(op.startsWith('NewArrayWithBuffer'))set([...x.literal]);
    else if(op==='NewArray')set(new Array(a[1]));
    else if(op==='PutOwnBySlotIdx'||op==='PutOwnBySlotIdxLong')v(0)[Object.keys(v(0))[a[2]]]=v(1);
    else if(op==='DefineOwnInDenseArray')v(0)[a[2]]=v(1);
    else if(op==='DefineOwnById') {
      const key={169:'level',143:'force'}[a[3]];
      if(!key)throw Error('Unsupported DefineOwnById '+a[3]);
      v(0)[key]=v(1);
    }
    else if(op.startsWith('Store')&&op.includes('ToEnvironment'))v(0)[a[1]]=v(2);
    else if(op==='Call') { const top=programs[fid].frame-3; set(Reflect.apply(v(1),r[top-a[2]],Array.from({length:a[2]-1},(_,i)=>r[top-a[2]-i-1]))); }
    else if(/^Call[1-4]$/.test(op))set(Reflect.apply(v(1),v(2),a.slice(3).map(id=>r[id])));
    else if(op==='IteratorBegin') {
      if(!Array.isArray(v(1)))throw Error('Audit iterator supports arrays only');set(0);
    }
    else if(op==='IteratorNext') {
      const state=v(1),source=v(2);let result;
      if(state!==undefined) {
        if(typeof state!=='number'||!Array.isArray(source))throw Error('Audit iterator supports array index only');
        if(state>=source.length)r[a[1]]=undefined;
        else {result=source[state];r[a[1]]=state+1;}
      }
      set(result);
    }
    else if(op==='IteratorClose') {
      if(v(0)!==undefined&&typeof v(0)!=='number')throw Error('Audit close supports array index only');
    }
    else if(op==='CallBuiltin' && a[1]===46) { Object.assign(r[22],r[21]); set(r[22]); }
    else if(op==='CallBuiltin' && a[1]===48) { r[11].push(...r[10]); set(r[11].length); }
    else if(op==='CallBuiltin' && a[1]===49) set(Reflect.apply(r[11],r[9],r[10]));
    else if(op==='Ret')return opts.trace?{value:v(0),trace}:v(0);
    else if(op==='Add'||op==='AddN')set(v(1)+v(2));
    else if(op==='Sub'||op==='SubN')set(v(1)-v(2));
    else if(op==='Mul'||op==='MulN')set(v(1)*v(2));
    else if(op==='Div'||op==='DivN')set(v(1)/v(2));
    else if(op==='Mod')set(v(1)%v(2));
    else if(op==='Inc')set(v(1)+1);
    else if(op==='Negate')set(-v(1));
    else if(op==='Not')set(!v(1));
    else if(op==='StrictEq')set(v(1)===v(2));
    else if(op==='StrictNeq')set(v(1)!==v(2));
    else if(op==='Eq')set(v(1)==v(2));
    else if(op==='Neq')set(v(1)!=v(2));
    else if(op==='Less')set(v(1)<v(2));
    else if(op==='LessEq')set(v(1)<=v(2));
    else if(op==='Greater')set(v(1)>v(2));
    else if(op==='GreaterEq')set(v(1)>=v(2));
    else if(op==='ToUint32')set(v(1)>>>0);
    else if(op==='ToInt32')set(v(1)|0);
    else if(op==='BitOr')set(v(1)|v(2));
    else if(op==='BitXor')set(v(1)^v(2));
    else if(op==='BitAnd')set(v(1)&v(2));
    else if(op==='URshift')set(v(1)>>>v(2));
    else if(op==='LShift')set(v(1)<<v(2));
    else if(op==='Jmp')jump=true;
    else if(op==='JmpTrue')jump=!!v(1);
    else if(op==='JmpFalse')jump=!v(1);
    else if(op==='JStrictEqual')jump=v(1)===v(2);
    else if(op==='JStrictNotEqual')jump=v(1)!==v(2);
    else if(op==='JEqual')jump=v(1)==v(2);
    else if(op==='JNotEqual')jump=v(1)!=v(2);
    else if(op==='JLess'||op==='JLessN')jump=v(1)<v(2);
    else if(op==='JLessEqual'||op==='JLessEqualN')jump=v(1)<=v(2);
    else if(op==='JGreater'||op==='JGreaterN')jump=v(1)>v(2);
    else if(op==='JGreaterEqual'||op==='JGreaterEqualN')jump=v(1)>=v(2);
    else if(op==='JNotLess'||op==='JNotLessN')jump=!(v(1)<v(2));
    else if(op==='JNotLessEqual')jump=!(v(1)<=v(2));
    else if(op==='JNotGreater')jump=!(v(1)>v(2));
    else if(op==='JNotGreaterEqual')jump=!(v(1)>=v(2));
    else if(op==='JmpTypeOfIs') {
      if(a[2]===128)jump=typeof v(1)==='function';
      else if(a[2]===253)jump=typeof v(1)!=='object' || v(1)===null;
      else if(a[2]===479)jump=typeof v(1)!=='number';
      else throw Error('Unsupported typeof mask '+a[2]);
    }
    else throw Error('Unsupported instruction '+fid+' '+x.address.toString(16)+' '+x.op);
    if(jump) {
      if(!byAddress.has(x.target))throw Error('Bad branch '+x.target);
      pc=byAddress.get(x.target)-1;
    }
  }
  throw Error('No return '+fid);
}
module.exports={execute,programs};
