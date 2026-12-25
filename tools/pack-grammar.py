"""Packs the weights of spaCy's en_core_web_sm 3.8.0 (Explosion, MIT licence) into data/english.bin for js/grammar.js.
Run only to rebuild that file: pip install spacy==3.8.*, install the model, then python3 tools/pack-grammar.py."""
import spacy,numpy as np,json,struct
nlp=spacy.load('en_core_web_sm')
tv=nlp.get_pipe('tok2vec').model;tg=nlp.get_pipe('tagger').model;pm=nlp.get_pipe('parser').model
buf=bytearray();man={}
def put(name,a,bits):
    a=np.asarray(a,dtype='f4');sh=list(a.shape);m=a.reshape(sh[0],-1);lim=127 if bits==8 else 32767
    sc=np.abs(m).max(1)/lim;sc[sc==0]=1
    q=np.round(m/sc[:,None]).astype('i1' if bits==8 else '<i2')
    while len(buf)%4: buf.append(0)
    man[name]=dict(o=len(buf),shape=sh,bits=bits,rows=sh[0],cols=int(m.shape[1]));buf.extend(sc.astype('<f4').tobytes());buf.extend(q.tobytes())
def raw(name,a):
    while len(buf)%4: buf.append(0)
    a=np.asarray(a,dtype='<f4').ravel();man[name]=dict(o=len(buf),n=int(a.size));buf.extend(a.tobytes())
E=[n for n in tv.walk() if n.name=='hashembed'];M=[n for n in tv.walk() if n.name=='maxout'];N=[n for n in tv.walk() if n.name=='layernorm']
print(len(E),len(M),len(N))
for i,e in enumerate(E): put(f'e{i}',e.get_param('E'),8);man[f'e{i}']['seed']=e.attrs['seed']
for i,(m,l) in enumerate(zip(M,N)):
    put(f'm{i}',m.get_param('W').reshape(288,-1),16);raw(f'mb{i}',m.get_param('b'));raw(f'g{i}',l.get_param('G'));raw(f'b{i}',l.get_param('b'))
s=[n for n in tg.walk() if n.name=='softmax'][0];put('tag',s.get_param('W'),16);raw('tagb',s.get_param('b'))
ws=[n for n in pm.walk() if n.has_dim('nO') is not None and n.name=='linear'];pa=[n for n in pm.walk() if n.name=='precomputable_affine'][0]
up=[w for w in ws if w.get_param('W').shape==(106,64)][0];lo=[w for w in ws if w.get_param('W').shape==(64,96)][0]
put('lo',lo.get_param('W'),16);raw('lob',lo.get_param('b'))
W=pa.get_param('W');print('affine',W.shape);put('aff',W.reshape(8*128,64),16);raw('affb',pa.get_param('b'));raw('pad',pa.get_param('pad'))
put('up',up.get_param('W'),16);raw('upb',up.get_param('b'))
print('unseen',pm.attrs.get('unseen_classes'))
tab=nlp.vocab.lookups.get_table('lexeme_norm')
from spacy.strings import hash_string
while len(buf)%8: buf.append(0)
norm=[(int(k),hash_string(v)) for k,v in tab.items()]
man['norm']=dict(o=len(buf),n=len(norm))
for k,v in sorted(norm): buf.extend(struct.pack('<QQ',k,v))
ex={}
for k,ps in nlp.tokenizer.rules.items():
    if any(c in k for c in '\t\n |~=') or not any(c.isalpha() for c in k): continue
    parts=[]
    for p in ps:
        d={spacy.symbols.NAMES[a] if isinstance(a,int) else a:v for a,v in p.items()}
        o=d['ORTH'];nm=d.get('NORM')
        parts.append(o+('~'+nm if nm and nm!=o else ''))
    ex[k]='='.join(parts)
from spacy.lang.norm_exceptions import BASE_NORMS
man['x']=dict(tags=list(nlp.get_pipe('tagger').labels),moves=nlp.get_pipe('parser').move_names,exc='|'.join(ex.values()),base=BASE_NORMS)
h=json.dumps(man,ensure_ascii=False,separators=(',',':')).encode();h+=b' '*(-len(h)%8)
open('data/english.bin','wb').write(b'CSEN'+struct.pack('<I',len(h))+h+bytes(buf));print('bytes',8+len(h)+len(buf),'exc',len(ex),len(man['x']['exc']))
