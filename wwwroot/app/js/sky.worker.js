// The sky: everything large that moves. One WebGL2 canvas, drawn in this worker so a busy page never makes it stutter.
//   sky    auroras, at a quarter of the resolution (they are soft, and it costs a sixteenth)
//   bodies glass towers, crystals and cubes, orbs with trails, and points that turn from one shape into another
//   final  sky + glow + stars + vignette + dither, at full resolution
// The page only says where it is ("menu", "games", …) and what is chosen; this file decides how that looks.
/* eslint-disable no-restricted-globals */

const V = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;\n';

// ------------------------------------------------------------------------------------------------ shaders

const QUAD_VS = V + `out vec2 v;void main(){v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(v*2.-1.,0.,1.);}`;

const SKY_HEAD = V + `in vec2 v;out vec4 o;
uniform vec2 uRes;uniform float uT,uW,uLevel;uniform vec3 uC0,uC1,uC2;uniform vec4 uCam;uniform sampler2D uN;
vec4 tx(vec2 p){return texture(uN,p);}
float h12(vec2 p){uvec2 q=uvec2(ivec2(p))*uvec2(1597334673u,3812015801u);uint n=(q.x^q.y)*1597334673u;n^=n>>15;return float(n)*(1./4294967295.);}
vec3 ray(){vec2 p=(v*2.-1.)*vec2(uRes.x/uRes.y,1.)*uCam.z;vec3 r=normalize(vec3(p,1.));
 float c=cos(uCam.y),s=sin(uCam.y);r.yz=vec2(r.y*c+r.z*s,r.z*c-r.y*s);
 c=cos(uCam.x);s=sin(uCam.x);r.xz=vec2(r.x*c+r.z*s,r.z*c-r.x*s);return r;}
`;

// Curtains: the same winding lines, looked up at many heights. Seen in perspective the layers join into folds with
// a sharp lower edge and rays that climb and fade.
const curtains = (o) => SKY_HEAD + `
const int STEPS=${o.steps};
vec3 curtain(vec3 rd,float jit){
 float inv=1./(rd.y*${o.lift}+${o.floor});
 vec3 sum=vec3(0.);float prev=0.;
 for(int i=0;i<STEPS;i++){
  float k=(float(i)+jit)/float(STEPS);
  float h=1.+k*k*${o.tall}+k*.16;
  vec2 p=rd.xz*(h*inv*${o.zoom});p.y-=uT*${o.travel};
  vec2 w=tx(p*.031+vec2(uT*.0031,-uT*.0019)).gb-.5;
  vec2 q=p+w*${o.fold};
  float a=tx(q*.0157+vec2(-uT*.00085,uT*.0012)).r;
  float b=tx(q*.0071+vec2(uT*.0006,uT*.0004)+.37).a;
  float d=abs(a-.5);
  float band=exp(-d*${o.sharp})+.10*exp(-d*9.);
  float rays=tx(vec2(q.x*.23+q.y*.07,q.y*.19-q.x*.05)+uT*.0024).b;
  rays=mix(1.,.18+1.55*rays*rays*1.7,smoothstep(.02,.5,k)*${o.rays});
  float here=smoothstep(.30,.62,b);
  float e=band*rays*(.18+here);
  e=mix(prev,e,.62);prev=e;
  float edge=smoothstep(0.,.055,k);
  float fall=edge*exp(-k*${o.fade});
  vec3 c=mix(uC0,uC1,smoothstep(.05,.42,k));c=mix(c,uC2,smoothstep(.34,.95,k));
  c=mix(c,${o.fringe},(1.-smoothstep(.02,.09,k))*.45);
  sum+=c*e*fall;
 }
 return sum*(${o.gain}/float(STEPS));
}
void main(){
 vec3 rd=ray();float j=h12(gl_FragCoord.xy+floor(uT*31.)*7.);
 float y=rd.y,water=0.;
 if(y<0.){water=1.;vec2 rp=rd.xz/(-y+.04);float rip=tx(rp*.06+vec2(0.,uT*.01)).g-.5;rd.y=-y*1.15+rip*.07*smoothstep(0.,.25,-y)+.004;rd.x+=rip*.05;rd=normalize(rd);}
 vec3 c=curtain(rd,j);
 c*=mix(1.,.34*exp(y*3.2),water);
 float hz=exp(-abs(y)*${o.haze});
 c+=mix(uC0,uC1,.5)*hz*${o.horizon}*(.6+.4*tx(vec2(rd.x*.2+uT*.002,.3)).r);
 c+=uC1*.012*(1.-water)*smoothstep(1.,0.,y);
 c*=1.+uLevel*.9;
 c=1.-exp(-c*${o.expo});
 o=vec4(c*uW,1.);
}`;

const SKIES = {
  boreal: curtains({ steps: 30, lift: '1.35', floor: '.135', tall: '1.15', zoom: '7.2', travel: '1.1', fold: '5.2', sharp: '46.', rays: '.95', fade: '2.7', fringe: 'vec3(1.,.35,.62)', gain: '10.5', haze: '9.', horizon: '.075', expo: '1.25' }),
  corona: curtains({ steps: 34, lift: '.92', floor: '.07', tall: '2.2', zoom: '8.4', travel: '.8', fold: '4.1', sharp: '40.', rays: '1.', fade: '1.9', fringe: 'vec3(.9,1.,.8)', gain: '9.6', haze: '6.', horizon: '.03', expo: '1.2' }),
  storm: curtains({ steps: 30, lift: '1.25', floor: '.12', tall: '1.5', zoom: '8.6', travel: '1.6', fold: '8.4', sharp: '38.', rays: '1.', fade: '2.1', fringe: 'vec3(1.,.8,.5)', gain: '10.4', haze: '7.', horizon: '.1', expo: '1.3' }),
  // Slow ribbons, close and wide: bent sheets of light over each other.
  silk: SKY_HEAD + `void main(){
 vec2 p=(v-.5)*vec2(uRes.x/uRes.y,1.);p.x+=uCam.x*.4;p.y-=uCam.y*.35-.12;vec3 c=vec3(0.);
 for(int i=0;i<7;i++){float f=float(i);
  vec2 w=tx(p*.16+vec2(uT*.0042+f*.071,f*.113-uT*.002)).gb-.5;
  float y=p.y+.16*sin(p.x*1.9+f*.85+uT*.11)+w.x*.62+(f-3.)*.052;
  float n=tx(vec2(p.x*.35+w.y*.5+uT*.006,f*.09+uT*.002)).r;
  float up=smoothstep(0.,.02,y)*exp(-y*(5.2-f*.35)),lo=smoothstep(0.,.05,-y)*exp(y*38.);
  float ray=.45+.9*tx(vec2(p.x*1.4+w.x*.8+f*.21,uT*.004)).b;
  vec3 k=mix(uC0,uC1,f/6.);k=mix(k,uC2,clamp(y*2.4,0.,1.));
  c+=k*(up*ray+lo*.6)*(.2+n*n*1.9)*.30;}
 c*=1.+uLevel*.8;o=vec4((1.-exp(-c*1.5))*uW,1.);}`,
  // The 2000 menu: deep blue fog, long lights drifting sideways in it.
  console: SKY_HEAD + `void main(){
 vec2 p=(v-.5)*vec2(uRes.x/uRes.y,1.);p+=vec2(uCam.x*.3,-uCam.y*.22);
 float a=tx(p*.085+vec2(uT*.0026,-uT*.0017)).a,b=tx(p*.13+vec2(-uT*.0021,uT*.0013)+a*.06).r,d=tx(p*.21+vec2(uT*.0033,uT*.0009)).a;
 float f=smoothstep(.26,.80,a*.5+b*.5);float low=smoothstep(.62,-.60,p.y+.10*(d-.5));
 vec3 deep=mix(uC2,uC1,.45);vec3 c=deep*(.030+.16*f*f)*(.35+.65*low)+uC1*.16*f*f*f*low*low;
 for(int i=0;i<3;i++){float k=float(i);float y=p.y+.30-k*.27+.06*sin(p.x*(1.1+.3*k)+uT*(.07+.02*k)+k*2.1);
  float x=fract(p.x*.17+uT*(.009+.004*k)*(mod(k,2.)*2.-1.)+k*.37);float ln=smoothstep(0.,.35,x)*smoothstep(1.,.65,x);
  c+=mix(uC1,vec3(1.),.12)*(exp(-y*y*2600.)*.34+exp(-y*y*130.)*.085)*ln*(.4+.6*f)*uCam.w;}
 c+=deep*(1.-uCam.w)*(.10+.34*f)*exp(-dot(p,p)*1.5);
 c*=1.+uLevel*.7;o=vec4((1.-exp(-c*1.55))*uW,1.);}`,
  // The aurora of version 3: soft lights circling each other in the two theme colours.
  mine: SKY_HEAD + `void main(){
 vec2 p=(v-.5)*vec2(uRes.x/uRes.y,1.);float R=max(uRes.x/uRes.y,1.);vec3 c=vec3(0.);
 for(int i=0;i<6;i++){float k=float(i);float s=mod(k,2.)*2.-1.;float a=k*1.0472+uT*.05*(s>0.?1.:-.7);
  vec2 q=vec2(cos(a)*(.24+mod(k,3.)*.08)*R,sin(a)*(.24+mod(k,3.)*.08)*.9);
  float d=length(p-q)/((.5+mod(k,2.)*.14)*R*.72);float g=max(0.,1.-d);c+=(mod(k,2.)<.5?uC0:uC1)*g*g*.62;}
 c*=1.+uLevel*.6;o=vec4((1.-exp(-c*1.25))*uW,1.);}`,
  // Behind the cloth: almost nothing, so the dots carry it.
  cloth: SKY_HEAD + `void main(){vec2 p=(v-.5)*vec2(uRes.x/uRes.y,1.);float n=tx(p*.13+vec2(uT*.003,uT*.002)).r;
 vec3 c=mix(uC2,uC0,v.x)*.055*smoothstep(.2,.9,n)*(1.-v.y*.6);o=vec4(c*uW,1.);}`,
};

const BLUR_FS = V + `in vec2 v;out vec4 o;uniform sampler2D uS;uniform vec2 uD;void main(){
 vec3 c=texture(uS,v).rgb*.227;c+=(texture(uS,v+uD*1.385).rgb+texture(uS,v-uD*1.385).rgb)*.316;c+=(texture(uS,v+uD*3.231).rgb+texture(uS,v-uD*3.231).rgb)*.0703;o=vec4(c,1.);}`;

const COPY_FS = V + `in vec2 v;out vec4 o;uniform sampler2D uS;void main(){o=vec4(texture(uS,v).rgb,1.);}`;
const FINAL_FS = V + `in vec2 v;out vec4 o;uniform sampler2D uS,uG;uniform vec2 uRes;uniform vec4 uF;uniform float uT,uHor;uniform vec3 uBase;
// uF: sky strength, star strength, vignette, glow
float h(uvec2 q){uint n=(q.x*1597334673u)^(q.y*3812015801u);n^=n>>15;n*=2246822519u;n^=n>>13;return float(n)*(1./4294967295.);}
void main(){
 vec3 s=texture(uS,v).rgb;vec3 c=uBase*(.35+.65*(1.-v.y))+s*uF.x;
 if(uF.y>.001){vec2 g=gl_FragCoord.xy/ (uRes.y/108.);uvec2 id=uvec2(g);float r=h(id);
  if(r>.984){vec2 f=fract(g)-vec2(.25+.5*h(id+7u),.25+.5*h(id+19u));float tw=.6+.4*sin(uT*(.6+r*40.-39.)+r*900.);
   float lum=dot(s,vec3(.4));c+=vec3(.78,.88,1.)*exp(-dot(f,f)*(70.+900.*h(id+3u)))*tw*uF.y*(1.-smoothstep(.02,.5,lum))*smoothstep(uHor,uHor+.22,v.y);}}
 c+=texture(uG,v).rgb*uF.w;
 vec2 q=v-.5;c*=1.-uF.z*dot(q,q)*1.35;
 c+=(h(uvec2(gl_FragCoord.xy)+uvec2(uint(uT*60.)*31u))-.5)/255.;
 o=vec4(c,1.);}`;

// Glass: faces are faint and catch the lights; edges are drawn as lines of light with soft sides, so nothing is jagged.
const GLASS_LIB = `uniform mat4 uVP;uniform vec3 uEye;uniform vec2 uOff;
vec3 qr(vec4 q,vec3 p){return p+2.*cross(q.xyz,cross(q.xyz,p)+q.w*p);}`;
const LIGHTS = `uniform vec4 uL[7];uniform vec3 uLc[7];uniform float uFog;
vec3 lit(vec3 p,float k){vec3 s=vec3(0.);for(int i=0;i<7;i++){vec3 d=uL[i].xyz-p;s+=uLc[i]*uL[i].w/(1.+dot(d,d)*k);}return s;}`;
const FACE_VS = V + `layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec4 iP;layout(location=3)in vec4 iS;layout(location=4)in vec4 iR;layout(location=5)in vec4 iC;
${GLASS_LIB}out vec3 vW,vN;out vec4 vC;out float vH;void main(){vec3 l=aP*iS.xyz;vW=iP.xyz+qr(iR,l);vN=qr(iR,aN);vC=iC;vH=aP.y+.5;gl_Position=uVP*vec4(vW,1.);gl_Position.xy+=uOff*gl_Position.w;}`;
const FACE_FS = V + `in vec3 vW,vN;in vec4 vC;in float vH;out vec4 o;uniform vec3 uEye;${LIGHTS}
void main(){vec3 n=normalize(vN),d=uEye-vW;float l=length(d);vec3 e=d/l;float f=pow(1.-abs(dot(n,e)),2.6);
 vec3 c=vC.rgb*(.0035+.085*f)*(.10+.90*vH*vH);
 vec3 s=vec3(0.);for(int i=0;i<7;i++){vec3 t=uL[i].xyz-vW;float q=dot(t,t);t/=sqrt(q+.0001);float sp=pow(max(dot(reflect(-t,n),e),0.),18.);
  s+=uLc[i]*uL[i].w*((.012+.09*max(dot(n,t),0.))/(1.+q*1.6)+sp*.22/(1.+q*.5));}
 o=vec4((c+s*(.35+.65*vC.rgb))*exp(-l*uFog)*vC.a,0.);}`;
const EDGE_VS = V + `layout(location=0)in vec3 aA;layout(location=1)in vec3 aB;layout(location=2)in vec4 iP;layout(location=3)in vec4 iS;layout(location=4)in vec4 iR;layout(location=5)in vec4 iC;
${GLASS_LIB}uniform vec2 uPx;uniform float uWide;out vec3 vW;out vec4 vC;out float vX,vH,vT;
void main(){vec3 a=iP.xyz+qr(iR,aA*iS.xyz),b=iP.xyz+qr(iR,aB*iS.xyz);vec4 ca=uVP*vec4(a,1.),cb=uVP*vec4(b,1.);
 int i=gl_VertexID%6;float e=(i==1||i==2||i==4)?1.:0.,s=(i==2||i==4||i==5)?1.:-1.;
 vec2 sa=ca.xy/max(ca.w,.01)/uPx,sb=cb.xy/max(cb.w,.01)/uPx;vec2 d=sb-sa;float L=length(d);d=L>.001?d/L:vec2(1.,0.);vec2 nn=vec2(-d.y,d.x);
 vec4 c=mix(ca,cb,e);vW=mix(a,b,e);float w=max(1.6,uWide*iS.w/max(c.w,.05)/uPx.y*.012);
 c.xy+=(nn*s*w+d*(e*2.-1.)*w*.4)*uPx*c.w;if(ca.w<.05||cb.w<.05)c=vec4(2.,2.,2.,1.);
 gl_Position=c;gl_Position.xy+=uOff*c.w;vX=s;vC=iC;vH=mix(aA.y,aB.y,e)+.5;vT=e;}`;
const EDGE_FS = V + `in vec3 vW;in vec4 vC;in float vX,vH,vT;out vec4 o;uniform vec3 uEye;${LIGHTS}
void main(){float g=exp(-vX*vX*4.2);float l=length(uEye-vW);vec3 c=vC.rgb*(.035+.34*vH*vH*vH)+lit(vW,2.6)*.42;o=vec4(c*g*exp(-l*uFog)*vC.a,0.);}`;

// Trails and orbs: pieces of ribbon between two points, and round lights.
const TRAIL_VS = V + `layout(location=0)in vec4 iA;layout(location=1)in vec4 iB;layout(location=2)in vec4 iC;uniform mat4 uVP;uniform vec2 uPx,uOff;out float vX,vT;out vec3 vC;
void main(){vec4 a=uVP*vec4(iA.xyz,1.),b=uVP*vec4(iB.xyz,1.);int i=gl_VertexID;float e=(i==1||i==2||i==4)?1.:0.,s=(i==2||i==4||i==5)?1.:-1.;
 vec2 sa=a.xy/max(a.w,.01)/uPx,sb=b.xy/max(b.w,.01)/uPx,d=sb-sa;float L=length(d);d=L>.001?d/L:vec2(1.,0.);vec4 c=mix(a,b,e);float t=mix(iA.w,iB.w,e);
 float w=max(.9,iC.w*t/max(c.w,.05)/uPx.y);c.xy+=vec2(-d.y,d.x)*s*w*uPx*c.w;if(a.w<.05||b.w<.05)c=vec4(2.,2.,2.,1.);gl_Position=c;gl_Position.xy+=uOff*c.w;vX=s;vT=t;vC=iC.rgb;}`;
const TRAIL_FS = V + `in float vX,vT;in vec3 vC;out vec4 o;void main(){float g=exp(-vX*vX*3.4);vec3 c=mix(vC,vec3(1.),vT*vT*vT*.7*g);o=vec4(c*g*vT*vT*.85,0.);}`;
const ORB_VS = V + `layout(location=0)in vec4 iA;layout(location=1)in vec4 iC;uniform mat4 uVP;uniform vec2 uPx,uOff;out vec2 q;out vec4 vC;
void main(){vec4 c=uVP*vec4(iA.xyz,1.);int i=gl_VertexID;q=vec2((i==1||i==2||i==4)?1.:-1.,(i==2||i==4||i==5)?1.:-1.);
 float w=iA.w/max(c.w,.05)/uPx.y;c.xy+=q*w*uPx*c.w;if(c.w<.05)c=vec4(2.,2.,2.,1.);gl_Position=c;gl_Position.xy+=uOff*c.w;vC=iC;}`;
const ORB_FS = V + `in vec2 q;in vec4 vC;out vec4 o;void main(){float d=dot(q,q);if(d>1.)discard;float r=sqrt(d);float core=smoothstep(.17,.07,r),halo=exp(-r*7.5)*1.1+exp(-r*3.1)*.22;float f=1.-r;
 o=vec4((vec3(1.)*core*1.2+mix(vC.rgb,vec3(1.),.25)*halo)*f*vC.a,0.);}`;

// Points: each has a place in every shape; the uniforms say which two, and how far between them.
const POINT_VS = V + `uniform mat4 uVP;uniform vec2 uPx,uOff;uniform int uA,uB,uCount;uniform float uM,uT,uSize,uSpin,uHour,uFade;uniform vec3 uC0,uC1,uC2,uEye;uniform float uH[24];uniform sampler2D uN;uniform float uSheet;uniform ivec2 uGrid;
out vec4 vC;
uint mx(uint h){h^=h>>16;h*=0x85ebca6bu;h^=h>>13;h*=0xc2b2ae35u;h^=h>>16;return h;}
float r(int i,uint k){return float(mx(uint(i)*2654435761u+k*40503u))/4294967295.;}
const float P=6.2831853;vec3 col;float glow;
vec3 ry(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(p.x*c+p.z*s,p.y,p.z*c-p.x*s);}
vec3 rx(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(p.x,p.y*c-p.z*s,p.y*s+p.z*c);}
vec3 edgeBox(int i,float t){int a=i%3;float u=float((i/3)%2)*2.-1.,w=float((i/6)%2)*2.-1.;t=t*2.-1.;return a==0?vec3(t,u,w):a==1?vec3(u,t,w):vec3(u,w,t);}
vec3 shape(int k,int i,out vec3 c,out float g){
 float a=r(i,1u),b=r(i,2u),d=r(i,3u),e=r(i,4u);g=1.;c=uC1;
 if(k==1){ // a globe: lines of longitude and latitude, land as denser light, and a few routes between places
  vec3 p;int m=i%10;if(m<3){float lo=floor(a*14.)/14.*P,la=(b-.5)*P*.5;p=vec3(cos(la)*cos(lo),sin(la),cos(la)*sin(lo));g=.34;}
  else if(m<5){float la=(floor(a*9.)+1.)/10.*3.14159-1.5708,lo=b*P;p=vec3(cos(la)*cos(lo),sin(la),cos(la)*sin(lo));g=.34;}
  else if(m<9){float y=a*2.-1.,lo=b*P,q=sqrt(1.-y*y);p=vec3(q*cos(lo),y,q*sin(lo));float n=textureLod(uN,vec2(lo/P,a*.6+.1),0.).a*.6+textureLod(uN,vec2(lo/P*2.,a),0.).g*.4;g=smoothstep(.47,.56,n)*1.25;p*=1.+.006*d;}
  else{int rt=i%7;float t=fract(a+uT*.05);vec3 u=normalize(vec3(r(rt,11u)-.5,r(rt,12u)-.5,r(rt,13u)-.5)),w=normalize(vec3(r(rt,21u)-.5,r(rt,22u)-.5,r(rt,23u)-.5));p=normalize(mix(u,w,t))*(1.02+.22*sin(t*3.1416));g=1.7*smoothstep(0.,.1,t)*smoothstep(1.,.9,t);c=mix(uC0,vec3(1.),.4);}
  return rx(ry(p,uT*.10),.32)*1.06;}
 if(k==2){ // dust rising along the towers
  int n=i%24;vec2 q=vec2(float(n%6)-2.5,float(n/6)-1.5)*.33;float h=uH[n]*1.35+.08;int s=(i/24)%4;vec2 o2=vec2(float(s%2)*2.-1.,float(s/2)*2.-1.)*.10;
  float y=fract(a+uT*(.02+.05*b));g=(.25+.9*y)*(.4+.6*d);c=mix(uC2,uC1,y);vec3 p=vec3(q.x+o2.x,y*h-.62,q.y+o2.y);if(i%9==0){p.xz+=(vec2(b,d)-.5)*.7;p.y=y*1.9-.66;g*=.8;}return rx(ry(p,.62+sin(uT*.11)*.16),.38);}
 if(k==3){ // a woven sheet, folding
  float x=float(i%uGrid.x)/float(uGrid.x-1)*2.-1.,z=float(i/uGrid.x)/float(uGrid.y-1)*2.-1.;float s=uSheet;
  float y=.22*sin(x*3.1+uT*.55+z*1.3)+.15*sin(z*4.3-uT*.42+x*2.)+.10*sin((x+z)*6.1+uT*.7);
  float dx=.22*3.1*cos(x*3.1+uT*.55+z*1.3)+.15*2.*cos(z*4.3-uT*.42+x*2.)+.61*cos((x+z)*6.1+uT*.7);
  g=clamp(.34+.55*dx,.07,1.5);c=mix(uC2,mix(uC1,uC0,x*.5+.5),smoothstep(-.35,.35,y));return rx(vec3(x*1.65*s,y*s,z*1.05*s),.72);}
 if(k==4){ // a cube inside a cube, as a save file would be drawn
  int l=i%5;float s=l<3?.61:l<4?.33:.47;vec3 p=edgeBox(i%12,a);if(l==4){p=vec3(a,b,d)*2.-1.;p=p/max(max(abs(p.x),abs(p.y)),abs(p.z));g=.32;c=uC2;}
  p*=s;p=l==3?ry(rx(p,-uT*.5),-uT*.62):ry(rx(p,uT*.21+.5),uT*.33);return p;}
 if(k==5){ // a knot of light
  float t=a*P*2.;float R=.72+.26*cos(1.5*t);vec3 p=vec3(R*cos(t),.34*sin(1.5*t),R*sin(t));float q=b*P,w=.055*sqrt(d);p+=vec3(cos(q)*cos(t),sin(q),cos(q)*sin(t))*w;
  float run=fract(a-uT*.035);g=.3+1.5*pow(run,7.)+.35*e;c=mix(uC2,uC0,run);return rx(ry(p,uT*.16),.95)*1.1;}
 if(k==6){ // twelve crystals, and the ring they stand on
  int n=i%14;if(n>11){float t=a*P;g=.5;return rx(vec3(cos(t),sin(t),0.)*(n==12?.66:1.22),-.18);}
  float t=float(n)/12.*P;float y=(b*2.-1.)*.20;int s=(i/14)%6;float q=float(s)/6.*P;vec3 p=vec3(cos(q)*.05,y,sin(q)*.05);
  g=n==int(uHour)?2.2:.22;c=n==int(uHour)?mix(uC1,vec3(1.),.35):uC1;p.y+=.94;float cs=cos(t),sn=sin(t);p=vec3(p.x*cs+p.y*sn,p.y*cs-p.x*sn,p.z);return rx(p,-.18);}
 // 0: the loose ring of dust the orbs fly through
 float t=a*P+uT*.06*(.5+b);float R=.82+(d-.5)*.55*(e+.15);g=.30*(.35+e);c=mix(uC1,uC2,d);return rx(vec3(cos(t)*R,(b-.5)*.34*(d+.2),sin(t)*R),.42);
}
void main(){int i=gl_VertexID;vec3 ca,cb;float ga,gb;vec3 a=shape(uA,i,ca,ga),b=shape(uB,i,cb,gb);float q=r(i,9u);
 float m=clamp(uM*1.7-q*.7,0.,1.);m=m*m*(3.-2.*m);vec3 p=mix(a,b,m);float tr=m*(1.-m)*4.;
 vec2 w=textureLod(uN,p.xy*.21+q*.02,0.).gb-.5;p+=vec3(w.x,w.y,w.x-w.y)*tr*.85;p=ry(p,tr*.5);
 vec4 c=uVP*vec4(p,1.);gl_Position=c;gl_Position.xy+=uOff*c.w;float dep=1./max(c.w,.1);
 gl_PointSize=clamp(uSize*dep*(.65+q*.8),1.,9.);vC=vec4(mix(ca,cb,m)*mix(ga,gb,m)*(1.+tr*.8)*uFade*clamp(dep*5.2-.45,.08,1.5)*2.3,1.);}`;
const POINT_FS = V + `in vec4 vC;out vec4 o;void main(){vec2 q=gl_PointCoord*2.-1.;float d=dot(q,q);if(d>1.)discard;float a=1.-d;o=vec4(vC.rgb*a*a*1.25,0.);}`;

// ------------------------------------------------------------------------------------------------ maths

const { sin, cos, PI, min, max, abs, exp, pow, hypot } = Math;
const TAU = PI * 2;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const span = (t, a, b) => ease((t - a) / (b - a));
function perspective(f, aspect, n, r) { const t = 1 / Math.tan(f / 2); return [t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0]; }
function look(e, c, u = [0, 1, 0]) {
  let z = [e[0] - c[0], e[1] - c[1], e[2] - c[2]]; let l = hypot(...z) || 1; z = z.map((x) => x / l);
  let x = [u[1] * z[2] - u[2] * z[1], u[2] * z[0] - u[0] * z[2], u[0] * z[1] - u[1] * z[0]]; l = hypot(...x) || 1; x = x.map((q) => q / l);
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const d = (a) => -(a[0] * e[0] + a[1] * e[1] + a[2] * e[2]);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, d(x), d(y), d(z), 1];
}
function mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[r + 4] * b[c * 4 + 1] + a[r + 8] * b[c * 4 + 2] + a[r + 12] * b[c * 4 + 3]; return o; }
function quat(x, y, z) { const a = cos(x / 2), b = sin(x / 2), c = cos(y / 2), d = sin(y / 2), e = cos(z / 2), f = sin(z / 2); return [b * c * e + a * d * f, a * d * e - b * c * f, a * c * f + b * d * e, a * c * e - b * d * f]; }
const hash = (n) => { n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
const rgb = (h) => { const n = parseInt(String(h).replace('#', ''), 16) || 0; return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
// Colours are picked by eye on screen but added up as light, so they are taken to linear-ish values first.
const lin = (h) => rgb(h).map((v) => pow(v, 1.7));

// ------------------------------------------------------------------------------------------------ state

let gl, canvas, W = 2, H = 2, cssW = 1, cssH = 1, dpr = 1, raf = 0, last = 0, on = true, T = 0, lost = false;
let cfg = { sky: 'boreal', colors: ['#3df0a0', '#2aa8ff', '#8f5bff'], base: '#020307', intensity: 1, speed: 1, stars: 1, vignette: 1, glow: 1, quality: 'auto', fps: 0, sharp: false, react: 0, reduce: false, form: true };
const prog = {}, buf = {}, tex = {};
let q = 4, every = 1, pts = 5184, frameNo = 0, slow = 0, fine = 0, cost = 0;
const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
let hours = Array.from({ length: 24 }, (_, i) => 0.15 + 0.6 * hash(i * 77 + 3));
let level = 0, levelTo = 0;

// What each place looks like. form: which shape; fa: how bright it is; off: where it sits on the screen (-1…1);
// dist: how far away; dim: how strong the sky is; pitch: where the sky camera looks; glass: which crystals are there.
const PLACES = {
  menu:     { fa: 1,   ox: -0.42, oy: 0.03, dist: 5.3, dim: 1,    pitch: 0.16, yaw: 0,     orbs: 1,   field: 0 },
  games:    { fa: 0,   ox: -0.62, oy: 0.10, dist: 5.4, dim: 0.62, pitch: 0.30, yaw: 0.22,  orbs: 0,   field: 0 },
  roblox:   { fa: 0,   ox: 0.4,   oy: 0.1,  dist: 5.6, dim: 0.5,  pitch: 0.26, yaw: 0.3,   orbs: 0,   field: 0 },
  friends:  { fa: 0,   ox: 0.4,   oy: 0.05, dist: 5.6, dim: 0.5,  pitch: 0.24, yaw: 0.1,   orbs: 0,   field: 0 },
  media:    { fa: 0,   ox: 0.2,   oy: 0.1,  dist: 5.4, dim: 0.6,  pitch: 0.22, yaw: -0.2,  orbs: 0,   field: 0 },
  lab:      { fa: 0,   ox: 0.4,   oy: 0.0,  dist: 5.6, dim: 0.6,  pitch: 0.2,  yaw: 0.5,   orbs: 0,   field: 0 },
  classes:  { fa: 0,   ox: 0.4,   oy: 0.05, dist: 5.6, dim: 0.75, pitch: 0.2,  yaw: 0.35,  orbs: 0,   field: 0 },
  browser:  { fa: 0.0, ox: 0.45,  oy: 0.05, dist: 6.2, dim: 0.85, pitch: 0.24, yaw: -0.25, orbs: 0,   field: 0 },
  work:     { fa: 0.34, ox: 0.10, oy: -0.42, dist: 3.4, dim: 0.34, pitch: 0.36, yaw: 0.4,  orbs: 0,   field: 0, form: 3 },
  console:  { fa: 0,   ox: 0.0,   oy: 0.0,  dist: 5.6, dim: 1.5,  pitch: 0.05, yaw: -0.4,  orbs: 0,   field: 1, sky: 'console' },
  extras:   { fa: 0.42, ox: 0.56, oy: 0.02, dist: 5.0, dim: 0.9,  pitch: 0.26, yaw: 0.6,   orbs: 0,   field: 0, form: 5 },
  settings: { fa: 0.75, ox: 0.64, oy: -0.02, dist: 5.2, dim: 0.42, pitch: 0.22, yaw: -0.6, orbs: 0.8, field: 0, form: 6 },
  sky:      { fa: 0,   ox: 0,     oy: 0,    dist: 5.4, dim: 1,    pitch: 0.18, yaw: 0,     orbs: 0,   field: 0 },
  send:     { fa: 0,   ox: 0,     oy: 0,    dist: 3.2, dim: 1.5,  pitch: 0.62, yaw: 0,     orbs: 1,   field: 0 },
};
let bare = false, place = 'menu', formWant = 2, formA = 0, formB = 2, morph = 1, boot = null, bootT = 0, sendAt = 0;
const cur = { fa: 0, ox: -0.4, oy: 0.02, dist: 4.5, dim: 0, pitch: 0.16, yaw: 0, orbs: 0, field: 0, towers: 0, cube: 0, crystals: 0, dust: 0, cloth: 0 };
const vel = {};
const skies = []; // { key, w, to }: the ones being shown, adding up while one takes over from another

function spring(key, to, dt, speed = 5.5) { // critically damped, so a change of mind halfway never jumps
  const v = vel[key] || 0, x = cur[key] - to, e = exp(-speed * dt), n = (v + speed * x) * dt;
  cur[key] = to + (x + n) * e; vel[key] = (v - speed * n) * e;
}

// ------------------------------------------------------------------------------------------------ gl helpers

function program(name, vs, fs) {
  const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const a = mk(gl.VERTEX_SHADER, vs), b = mk(gl.FRAGMENT_SHADER, fs), p = gl.createProgram();
  gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
    const log = [gl.getShaderInfoLog(a), gl.getShaderInfoLog(b), gl.getProgramInfoLog(p)].filter(Boolean).join('\n');
    postMessage({ t: 'error', text: `sky shader ${name}: ${log}` });
    return (prog[name] = null);
  }
  gl.deleteShader(a); gl.deleteShader(b);
  const u = {};
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const x = gl.getActiveUniform(p, i); u[x.name.replace('[0]', '')] = gl.getUniformLocation(p, x.name); }
  return (prog[name] = { p, u });
}
// 'void' is the black of the 2000 console menu: no aurora at all, only the shapes, orbs and a few stars.
const sky = (key) => (SKIES[key] ? prog['sky_' + key] || program('sky_' + key, QUAD_VS, SKIES[key]) : null);

// Smooth noise that repeats, made once: r slow hills, g medium, b fine (the rays), a where there is light at all.
function noise() {
  const N = 256, out = new Float32Array(N * N * 4);
  const layer = (cells, seed) => {
    const g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = hash(i * 131 + seed * 7919);
    return (x, y) => { const fx = x * cells / N, fy = y * cells / N, ix = fx | 0, iy = fy | 0; let u = fx - ix, w = fy - iy; u = u * u * u * (u * (u * 6 - 15) + 10); w = w * w * w * (w * (w * 6 - 15) + 10); const a = ix % cells, b = (ix + 1) % cells, c = iy % cells * cells, d = (iy + 1) % cells * cells; return mix(mix(g[a + c], g[b + c], u), mix(g[a + d], g[b + d], u), w); };
  };
  const r = [layer(5, 1), layer(11, 2)], g = [layer(9, 3), layer(19, 4), layer(37, 5)], b = [layer(48, 6), layer(96, 7)], a = [layer(6, 8), layer(13, 9)];
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i += 4) {
    out[i] = r[0](x, y) * 0.74 + r[1](x, y) * 0.26; out[i + 1] = g[0](x, y) * 0.55 + g[1](x, y) * 0.3 + g[2](x, y) * 0.15;
    out[i + 2] = b[0](x, y) * 0.62 + b[1](x, y) * 0.38; out[i + 3] = a[0](x, y) * 0.68 + a[1](x, y) * 0.32;
  }
  tex.noise = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex.noise);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, N, N, 0, gl.RGBA, gl.FLOAT, out); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
}

function target(name, w, h) {
  const t = tex[name] || (tex[name] = { tex: gl.createTexture(), fb: gl.createFramebuffer() });
  if (t.w === w && t.h === h) return t;
  t.w = w; t.h = h;
  gl.bindTexture(gl.TEXTURE_2D, t.tex);
  const half = tex.half;
  gl.texImage2D(gl.TEXTURE_2D, 0, half ? gl.R11F_G11F_B10F : gl.RGBA8, w, h, 0, half ? gl.RGB : gl.RGBA, half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
  return t;
}

// The two solids: a box and a six-sided crystal with pointed ends. Faces as triangles, edges as pairs of points.
function solids() {
  const faces = (list) => { const o = []; for (const f of list) { const [a, b, c] = f; const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = hypot(...n) || 1; n = n.map((x) => x / l); for (let i = 1; i < f.length - 1; i++) for (const p of [f[0], f[i], f[i + 1]]) o.push(...p, ...n); } return o; };
  const c = (x, y, z) => [x - 0.5, y - 0.5, z - 0.5];
  const box = [[c(0, 0, 0), c(0, 1, 0), c(1, 1, 0), c(1, 0, 0)], [c(0, 0, 1), c(1, 0, 1), c(1, 1, 1), c(0, 1, 1)], [c(0, 0, 0), c(0, 0, 1), c(0, 1, 1), c(0, 1, 0)], [c(1, 0, 0), c(1, 1, 0), c(1, 1, 1), c(1, 0, 1)], [c(0, 1, 0), c(0, 1, 1), c(1, 1, 1), c(1, 1, 0)], [c(0, 0, 0), c(1, 0, 0), c(1, 0, 1), c(0, 0, 1)]];
  const be = []; for (const [a, b] of [[0, 1], [1, 3], [3, 2], [2, 0]]) for (const f of [0, 1]) be.push([c(a & 1, f, a >> 1), c(b & 1, f, b >> 1)]); for (const i of [0, 1, 2, 3]) be.push([c(i & 1, 0, i >> 1), c(i & 1, 1, i >> 1)]);
  const ring = (y, r) => Array.from({ length: 6 }, (_, i) => [cos(i * TAU / 6) * r, y, sin(i * TAU / 6) * r]);
  const lo = ring(-0.38, 0.5), hi = ring(0.38, 0.5), tl = ring(-0.5, 0.2), th = ring(0.5, 0.2), hex = [], he = [];
  for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; hex.push([lo[i], hi[i], hi[j], lo[j]], [hi[i], th[i], th[j], hi[j]], [tl[i], lo[i], lo[j], tl[j]]); he.push([lo[i], hi[i]], [hi[i], hi[j]], [lo[i], lo[j]], [hi[i], th[i]], [th[i], th[j]], [lo[i], tl[i]], [tl[i], tl[j]]); }
  hex.push(th, tl);
  for (const [name, f, e] of [['box', box, be], ['hex', hex, he]]) {
    const fd = new Float32Array(faces(f)), ed = []; for (const [a, b] of e) for (let k = 0; k < 6; k++) ed.push(...a, ...b);
    const mk = (d) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); return b; };
    buf[name] = { inst: gl.createBuffer(), data: new Float32Array(16 * 240), n: 0, faces: fd.length / 6, edges: ed.length / 6 };
    const b = buf[name], fb = mk(fd), eb = mk(new Float32Array(ed));
    gl.bindBuffer(gl.ARRAY_BUFFER, b.inst); gl.bufferData(gl.ARRAY_BUFFER, b.data.byteLength, gl.DYNAMIC_DRAW);
    for (const [key, vb] of [['vf', fb], ['ve', eb]]) {
      b[key] = gl.createVertexArray(); gl.bindVertexArray(b[key]);
      gl.bindBuffer(gl.ARRAY_BUFFER, vb); for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12); }
      gl.bindBuffer(gl.ARRAY_BUFFER, b.inst); for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(2 + i); gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, 64, i * 16); gl.vertexAttribDivisor(2 + i, 1); }
    }
  }
  buf.trail = { vao: gl.createVertexArray(), b: gl.createBuffer(), data: new Float32Array(12 * 420), n: 0 };
  gl.bindVertexArray(buf.trail.vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf.trail.b); gl.bufferData(gl.ARRAY_BUFFER, buf.trail.data.byteLength, gl.DYNAMIC_DRAW);
  for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(i, 1); }
  buf.orb = { vao: gl.createVertexArray(), b: gl.createBuffer(), data: new Float32Array(8 * 24), n: 0 };
  gl.bindVertexArray(buf.orb.vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf.orb.b); gl.bufferData(gl.ARRAY_BUFFER, buf.orb.data.byteLength, gl.DYNAMIC_DRAW);
  for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(i, 1); }
  buf.none = gl.createVertexArray(); gl.bindVertexArray(buf.none);
}

function start() {
  gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
  if (!gl) { postMessage({ t: 'none' }); return false; }
  for (const k in prog) delete prog[k]; for (const k in tex) delete tex[k];
  tex.half = !!gl.getExtension('EXT_color_buffer_float'); gl.getExtension('OES_texture_float_linear');
  noise(); solids();
  program('blur', QUAD_VS, BLUR_FS); program('copy', QUAD_VS, COPY_FS); program('final', QUAD_VS, FINAL_FS); program('face', FACE_VS, FACE_FS); program('edge', EDGE_VS, EDGE_FS);
  program('trail', TRAIL_VS, TRAIL_FS); program('orb', ORB_VS, ORB_FS); program('point', POINT_VS, POINT_FS);
  return true;
}

function size() {
  const full = cssW * cssH * dpr * dpr, cap = cfg.sharp ? 8.4e6 : 2.45e6, k = min(1, Math.sqrt(cap / max(1, full)));
  W = max(2, Math.round(cssW * dpr * k)); H = max(2, Math.round(cssH * dpr * k));
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
}

// ------------------------------------------------------------------------------------------------ what is in the scene

const push = (b, p, s, r, c) => { if (b.n >= 240) return; b.data.set([p[0], p[1], p[2], 0, s[0], s[1], s[2], s[3] ?? 1, r[0], r[1], r[2], r[3], c[0], c[1], c[2], c[3]], b.n * 16); b.n++; };
let C = [[0, 1, 0], [0, 0, 1], [1, 0, 1]];
const tint = (a, b, t, k = 1) => [0, 1, 2].map((i) => mix(C[a][i], C[b][i], t) * k);

// The field of towers the startup flies over. The front ones are your games.
const FIELD = [];
for (let z = 0; z < 15; z++) for (let x = 0; x < 13; x++) {
  const i = z * 13 + x, j = hash(i * 13 + 5), k = hash(i * 29 + 11); if (hash(i * 7 + 2) < 0.14) continue;
  FIELD.push({ x: (x - 6) * 1.55 + (j - 0.5) * 0.7, z: -z * 1.75 + (k - 0.5) * 0.8, s: 0.55 + 0.5 * k, h: 0.5 + 3.4 * pow(j, 2.6), d: hash(i * 3 + 1), own: -1 });
}
[...FIELD].sort((a, b) => (abs(a.x) + abs(a.z + 9) * 0.7) - (abs(b.x) + abs(b.z + 9) * 0.7)).slice(0, 24).forEach((f, i) => { f.own = i; });

// Where an orb is at time t. ring: the menu's loose orbit. race: between the towers of the startup.
function orbAt(k, t, race, out) {
  const s = k * 0.897, a = t * (0.62 + 0.05 * k) + s;
  const R = 0.92 + 0.22 * sin(t * 0.31 + k * 1.7) + 0.1 * sin(t * 0.83 + k);
  let x = cos(a) * R, y = 0.30 * sin(a * 2 + k * 1.1) + 0.16 * sin(t * 0.47 + k * 2.3), z = sin(a) * R;
  const ty = y * 0.92 - z * 0.39, tz = y * 0.39 + z * 0.92; y = ty; z = tz;
  if (race > 0) {
    const p = t * 2.3 + k * 2.1, rx = 4.2 * sin(p * 0.43 + k * 1.9) + 1.5 * sin(p * 0.97 + k), rz = -9.5 - 7.5 * cos(p * 0.31 + k * 1.3), ry = 0.85 + 0.6 * sin(p * 0.7 + k) + max(0, race - 1) * 7;
    x = mix(x, rx, min(1, race)); y = mix(y, ry, min(1, race)); z = mix(z, rz, min(1, race));
  }
  out[0] = x; out[1] = y; out[2] = z; return out;
}

const ORB_TINT = [[1, 1, 0.1], [1, 1, 0], [0, 1, 0.35], [1, 2, 0.35], [1, 2, 0.7], [0, 1, 0.6], [1, 1, 0]];
const LP = new Float32Array(28), LC = new Float32Array(21), P0 = [0, 0, 0], P1 = [0, 0, 0];

function orbs(strength, race, count, t, long) {
  const tr = buf.trail, ob = buf.orb; tr.n = ob.n = 0;
  for (let k = 0; k < 7; k++) {
    const c = tint(...ORB_TINT[k]), a = k < count ? strength : 0;
    orbAt(k, t, race, P0);
    LP.set([P0[0], P0[1], P0[2], a * (race > 0.5 ? 10 : 0.32)], k * 4); LC.set(c, k * 3);
    if (a < 0.01) continue;
    const size = race > 0.5 ? 0.62 : 0.30;
    ob.data.set([P0[0], P0[1], P0[2], size, c[0], c[1], c[2], a], ob.n++ * 8);
    const N = 46; let px = P0[0], py = P0[1], pz = P0[2];
    for (let j = 1; j <= N; j++) {
      orbAt(k, t - j * long, race, P1);
      if (tr.n < 420) tr.data.set([px, py, pz, (1 - (j - 1) / N) * a, P1[0], P1[1], P1[2], (1 - j / N) * a, c[0], c[1], c[2], race > 0.5 ? 0.050 : 0.026], tr.n++ * 12);
      px = P1[0]; py = P1[1]; pz = P1[2];
    }
  }
}

function glass(t, hourNow, b) {
  const box = buf.box, hex = buf.hex; box.n = hex.n = 0;
  if (b) { // startup: the field, rising as the camera falls towards it
    const a = b.field; if (a <= 0.003) return;
    for (const f of FIELD) {
      const grow = span(b.t, 0.3 + f.d * 1.2, 2.1 + f.d * 1.6), h = (f.own >= 0 ? 0.6 + hours[f.own] * 4.6 : f.h) * grow;
      const c = tint(1, f.own >= 0 ? 0 : 2, f.own >= 0 ? 0.25 : f.d * 0.55, f.own >= 0 ? 1.25 : 0.62); push(box, [f.x, h / 2 - 1.2, f.z], [f.s, h, f.s, 1], [0, 0, 0, 1], [...c, a]);
    }
    return;
  }
  const A = cur;
  if (A.towers > 0.01) for (let i = 0; i < 24; i++) { // your games, as on the startup; the same turn as the dust around them
    const x = (i % 6 - 2.5) * 0.33, z = ((i / 6 | 0) - 1.5) * 0.33, h = (hours[i] * 1.35 + 0.08) * ease(A.towers * 1.5 - hash(i) * 0.5), y = h / 2 - 0.62, w = 0.62 + sin(t * 0.11) * 0.16;
    const rx = x * cos(w) + z * sin(w), rz = z * cos(w) - x * sin(w), c38 = cos(0.38), s38 = sin(0.38);
    push(box, [rx, y * c38 - rz * s38, y * s38 + rz * c38], [0.20, h, 0.20, 0.5], mulq(quat(0.38, 0, 0), quat(0, w, 0)), [...tint(1, 0, hours[i] * 0.5).map((v) => mix(v, 0.5, 0.12)), A.towers * 0.5]);
  }
  if (A.cube > 0.01) {
    push(box, [0, 0, 0], [1.22, 1.22, 1.22, 1], mulq(quat(0, t * 0.33, 0), quat(t * 0.21 + 0.5, 0, 0)), [...tint(1, 2, 0.15), A.cube * 0.85]);
    push(box, [0, 0, 0], [0.66, 0.66, 0.66, 0.8], mulq(quat(0, -t * 0.62, 0), quat(-t * 0.5, 0, 0)), [...tint(1, 0, 0.35), A.cube]);
    for (let i = 0; i < 5; i++) { const a = t * 0.24 + i * 1.257, r = 1.14 + 0.1 * sin(t * 0.5 + i); push(box, [cos(a) * r, sin(a * 1.7 + i) * 0.55, sin(a) * r], [0.13, 0.13, 0.13, 0.5], quat(t * 0.7 + i, t * 0.5, i), [...tint(1, 0, i / 5), A.cube]); }
  }
  if (A.crystals > 0.01) for (let i = 0; i < 12; i++) { // the clock: the hour's crystal is lit, and fills as it passes
    const a = i / 12 * TAU, lit = i === Math.floor(hourNow) % 12, r = 0.94, part = hourNow % 1, open = ease(A.crystals * 1.6 - i / 12 * 0.6);
    const x = sin(a) * r, y = cos(a) * r, c18 = cos(-0.18), s18 = sin(-0.18), spin = quat(0, t * 0.35 + i * 0.4, 0);
    const c = lit ? tint(1, 0, 0.25, 1).map((v) => mix(v, 1, 0.45) * (2.2 + 1.6 * part)) : tint(1, 2, 0.3, 0.42);
    push(hex, [x, y * c18, y * s18], [0.15, 0.52 * open, 0.15, lit ? 1.1 : 0.6], mulq(mulq(quat(-0.18, 0, 0), quat(0, 0, -a)), spin), [...c, A.crystals * (lit ? 1.25 : 0.9)]);
  }
  if (A.field > 0.01) for (let i = 0; i < 34; i++) { // the console screen: cubes turning slowly in the fog
    const a = hash(i * 5 + 1), b2 = hash(i * 9 + 4), c2 = hash(i * 17 + 7), s = 0.28 + 0.75 * pow(c2, 2.2);
    const x = ((a * 11 + t * 0.05 * (0.5 + b2)) % 11) - 5.5, y = (b2 - 0.5) * 5 + 0.16 * sin(t * 0.3 + i), z = -c2 * 5.5 - 0.6;
    push(box, [x, y, z], [s, s, s, 0.8], quat(t * (0.10 + 0.16 * a) + i, t * (0.12 + 0.1 * b2) + i * 2, i), [...tint(1, 2, c2 * 0.5, 1), A.field * 1.9 * clamp(1.2 - abs(x) / 5.5)]);
  }
}
function mulq(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }

// ------------------------------------------------------------------------------------------------ drawing

let VP, eye, off, fog, hourNow = 0;

function bodies(px, scale) { // scale: 1 at full size, smaller in the glow target, where lines have to stay visible
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  const common = (p) => { gl.useProgram(p.p); gl.uniformMatrix4fv(p.u.uVP, false, VP); p.u.uOff && gl.uniform2f(p.u.uOff, off[0], off[1]); p.u.uPx && gl.uniform2f(p.u.uPx, px[0], px[1]); p.u.uEye && gl.uniform3f(p.u.uEye, ...eye); if (p.u.uL) { gl.uniform4fv(p.u.uL, LP); gl.uniform3fv(p.u.uLc, LC); gl.uniform1f(p.u.uFog, fog); } };
  for (const key of ['box', 'hex']) {
    const b = buf[key]; if (!b.n) continue;
    if (prog.face) { common(prog.face); gl.bindVertexArray(b.vf); gl.drawArraysInstanced(gl.TRIANGLES, 0, b.faces, b.n); }
    if (prog.edge) { common(prog.edge); gl.uniform1f(prog.edge.u.uWide, 1); gl.bindVertexArray(b.ve); gl.drawArraysInstanced(gl.TRIANGLES, 0, b.edges, b.n); }
  }
  if (buf.trail.n && prog.trail) { common(prog.trail); gl.bindVertexArray(buf.trail.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, buf.trail.n); }
  const p = prog.point;
  if (p && cur.dust > 0.01) {
    common(p); const u = p.u; gl.bindVertexArray(buf.none); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex.noise); gl.uniform1i(u.uN, 0);
    gl.uniform1i(u.uA, formA); gl.uniform1i(u.uB, formB); gl.uniform1f(u.uM, morph); gl.uniform1f(u.uT, T); gl.uniform1f(u.uHour, Math.floor(hourNow) % 12); gl.uniform1f(u.uSheet, place === 'work' ? 2.1 : 0.62); gl.uniform2i(u.uGrid, 96, 54);
    gl.uniform1f(u.uSize, H / 1080 * 17 * scale); gl.uniform1f(u.uFade, cur.dust * (scale < 1 ? 0.8 : 1)); gl.uniform1fv(u.uH, hours);
    gl.uniform3f(u.uC0, ...C[0]); gl.uniform3f(u.uC1, ...C[1]); gl.uniform3f(u.uC2, ...C[2]);
    gl.drawArrays(gl.POINTS, 0, pts);
  }
  if (p && cur.cloth > 0.01) { // the cloth as a whole sky: the same sheet, wide, further back, always facing you
    const keepVP = VP, keepOff = off, d = 3.1; VP = mul(perspective(0.85, W / H, 0.1, 60), look([pointer.sx * 0.25, 0.1 + pointer.sy * 0.12, d], [0, 0, 0])); off = [0, -0.08]; common(p);
    const u = p.u; gl.bindVertexArray(buf.none); gl.uniform1i(u.uA, 3); gl.uniform1i(u.uB, 3); gl.uniform1f(u.uM, 1); gl.uniform1f(u.uT, T * 0.6); gl.uniform1f(u.uSheet, 1.9); gl.uniform2i(u.uGrid, 192, 108);
    gl.uniform1f(u.uSize, H / 1080 * 10.5 * scale); gl.uniform1f(u.uFade, cur.cloth * cur.dim * 0.8); gl.uniform3f(u.uC0, ...C[0]); gl.uniform3f(u.uC1, ...C[1]); gl.uniform3f(u.uC2, ...C[2]);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex.noise); gl.uniform1i(u.uN, 0); gl.uniform1fv(u.uH, hours); gl.drawArrays(gl.POINTS, 0, 20736);
    VP = keepVP; off = keepOff;
  }
  if (buf.orb.n && prog.orb) { common(prog.orb); gl.bindVertexArray(buf.orb.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, buf.orb.n); }
  gl.disable(gl.BLEND);
}

function drawSky(t, w) {
  const tg = target('sky', max(2, Math.ceil(W / q)), max(2, Math.ceil(H / q)));
  gl.bindFramebuffer(gl.FRAMEBUFFER, tg.fb); gl.viewport(0, 0, tg.w, tg.h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.bindVertexArray(buf.none); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  for (const s of skies) {
    if (s.w < 0.004) continue;
    const p = sky(s.key); if (!p) continue;
    gl.useProgram(p.p); const u = p.u;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex.noise); gl.uniform1i(u.uN, 0);
    u.uRes && gl.uniform2f(u.uRes, tg.w, tg.h); gl.uniform1f(u.uT, t + 40); gl.uniform1f(u.uW, s.w * w); u.uLevel && gl.uniform1f(u.uLevel, level);
    u.uC0 && gl.uniform3f(u.uC0, ...C[0]); u.uC1 && gl.uniform3f(u.uC1, ...C[1]); u.uC2 && gl.uniform3f(u.uC2, ...C[2]);
    u.uCam && gl.uniform4f(u.uCam, cur.yaw + pointer.sx * 0.05, cur.pitch + pointer.sy * 0.03, s.key === 'corona' ? 0.95 : 0.62, boot ? 0.12 : s.key === 'console' ? 0.45 : 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const ac = target('acc', tg.w, tg.h), keep = ac.fresh === tg.w + 'x' + tg.h && frameNo > 2; ac.fresh = tg.w + 'x' + tg.h;
  gl.bindFramebuffer(gl.FRAMEBUFFER, ac.fb); gl.blendColor(0, 0, 0, keep ? (boot ? 0.4 : 0.22) : 1); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
  const cp = prog.copy; gl.useProgram(cp.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tg.tex); gl.uniform1i(cp.u.uS, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.disable(gl.BLEND);
}

function frame(now) {
  raf = 0; if (!on || lost) return;
  raf = requestAnimationFrame(frame);
  const gap = now - last; if (gap < 1000 / (cfg.fps || 120) - 1.5) return; // 0: by itself, at most 120
  const dt = min(0.05, max(0.001, gap / 1000)); last = now; frameNo++;
  const sp = cfg.reduce ? 0.25 : cfg.speed; T += dt * sp; govern(gap);

  pointer.sx += (pointer.x - pointer.sx) * min(1, dt * 3); pointer.sy += (pointer.y - pointer.sy) * min(1, dt * 3);
  level += (levelTo * cfg.react - level) * min(1, dt * (levelTo * cfg.react > level ? 14 : 3.2));
  const d = new Date(); hourNow = d.getHours() % 12 + d.getMinutes() / 60;

  const P = PLACES[place] || PLACES.menu; let b = null;
  if (boot) { bootT += dt; b = bootFrame(dt); if (!boot) b = null; }
  if (!boot) {
    const k = 4.6;
    for (const key of ['fa', 'ox', 'oy', 'dist', 'dim', 'pitch', 'yaw', 'orbs', 'field']) spring(key, P[key] * ((key === 'fa' || key === 'orbs') && (!cfg.form || (bare && place === 'menu')) ? 0 : 1), dt, key === 'yaw' || key === 'pitch' ? 2.6 : k);
    const shape = place === 'menu' ? formB : P.form ?? -1, vis = P.fa > 0 && cfg.form && !(bare && place === 'menu') ? 1 : 0;
    spring('towers', shape === 2 && place === 'menu' ? vis : 0, dt, 4); spring('cube', shape === 4 ? vis : 0, dt, 4); spring('crystals', shape === 6 ? vis : 0, dt, 4);
    spring('dust', cur.fa * (cfg.form ? 1 : 0), dt, 9);
    spring('cloth', cfg.sky === 'cloth' && place !== 'work' && !P.sky ? 1 : 0, dt, 3);
    const want = P.form ?? (place === 'menu' ? formWant : formB);
    if (want !== formB && (morph >= 0.999 || morph < 0.15)) { if (morph >= 0.999) formA = formB; formB = want; morph = 0; }
    if (morph < 1) morph = min(1, morph + dt / (cfg.reduce ? 0.2 : 0.95));
  }

  // The sky being shown, and the one it is turning from.
  const wantSky = boot ? null : P.sky && cfg.sky !== 'cloth' ? P.sky : cfg.sky;
  if (wantSky) { if (!skies.some((s) => s.key === wantSky)) skies.push({ key: wantSky, w: 0, to: 1 }); for (const s of skies) s.to = s.key === wantSky ? 1 : 0; }
  for (const s of skies) s.w += (s.to - s.w) * min(1, dt * (boot ? 60 : 2.4));
  for (let i = skies.length - 1; i >= 0; i--) if (skies[i].to === 0 && skies[i].w < 0.01) skies.splice(i, 1);

  // Camera for the bodies. On the startup it flies; elsewhere it looks at the shape, placed left or right on the screen.
  const aspect = W / H; let proj;
  if (b) { proj = perspective(b.fov, aspect, 0.1, 80); eye = b.eye; VP = mul(proj, look(b.eye, b.at, b.up)); off = [0, 0]; fog = 0.052; }
  else {
    const yaw = pointer.sx * 0.14, pit = 0.05 - pointer.sy * 0.10, D = cur.dist;
    eye = [sin(yaw) * D, sin(pit) * D, cos(yaw) * D]; proj = perspective(0.62, aspect, 0.1, 60); VP = mul(proj, look(eye, [0, 0, 0])); off = [cur.ox * min(1, 1.2 * aspect / 1.78), cur.oy]; fog = cur.field > 0.4 ? 0.05 : 0.02;
  }
  const race = b ? b.race : 0; orbs(b ? b.orbs : cur.orbs * cfg.form, race, b ? b.count : 7, T, race > 0.5 ? 0.019 : 0.022);
  glass(T, hourNow, b);
  for (const [k, n] of [['box', 16], ['hex', 16]]) if (buf[k].n) { gl.bindBuffer(gl.ARRAY_BUFFER, buf[k].inst); gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf[k].data, 0, buf[k].n * n); }
  if (buf.trail.n) { gl.bindBuffer(gl.ARRAY_BUFFER, buf.trail.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf.trail.data, 0, buf.trail.n * 12); }
  if (buf.orb.n) { gl.bindBuffer(gl.ARRAY_BUFFER, buf.orb.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf.orb.data, 0, buf.orb.n * 8); }

  if (frameNo % every === 0 || !tex.sky || boot) drawSky(T, 1);

  // Glow: the bodies again, small, then blurred both ways.
  const any = buf.box.n || buf.hex.n || buf.trail.n || buf.orb.n || cur.dust > 0.01 || cur.cloth > 0.01, gw = max(2, W >> 2), gh = max(2, H >> 2), ga = target('ga', gw, gh), gb = target('gb', gw, gh);
  gl.bindFramebuffer(gl.FRAMEBUFFER, ga.fb); gl.viewport(0, 0, gw, gh); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  if (any && cfg.glow > 0) {
    bodies([2 / gw, 2 / gh], 0.34);
    const p = prog.blur; gl.useProgram(p.p); gl.bindVertexArray(buf.none); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(p.u.uS, 0);
    for (const r of [1, 2.2]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, gb.fb); gl.bindTexture(gl.TEXTURE_2D, ga.tex); gl.uniform2f(p.u.uD, r / gw, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, ga.fb); gl.bindTexture(gl.TEXTURE_2D, gb.tex); gl.uniform2f(p.u.uD, 0, r / gh); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
  const f = prog.final, u = f.u, dim = b ? b.dim : cur.dim; gl.useProgram(f.p); gl.bindVertexArray(buf.none);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex.acc.tex); gl.uniform1i(u.uS, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, ga.tex); gl.uniform1i(u.uG, 1);
  gl.uniform2f(u.uRes, W, H); gl.uniform1f(u.uT, T); const base = lin(cfg.base); gl.uniform3f(u.uBase, base[0], base[1], base[2]);
  const starry = ['boreal', 'corona', 'storm', 'silk'].includes(wantSky || 'boreal') ? 1 : wantSky === 'void' ? 0.45 : 0.15;
  gl.uniform4f(u.uF, dim * cfg.intensity, cfg.stars * starry * min(1, dim * 1.1) * (b ? b.stars : 1), cfg.vignette, 0.85 * cfg.glow); gl.uniform1f(u.uHor, 0.5 - cur.pitch * 0.8);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  if (any) bodies([2 / W, 2 / H], 1);
}

// ------------------------------------------------------------------------------------------------ the startup

// All times in seconds. 'short' runs the same thing from the moment the camera lifts.
function bootFrame(dt) {
  const t = bootT, e = boot;
  const fall = span(t, 0.4, 4.6), lift = span(t, 4.2, 6.1), out = span(t, 7.4, 8.6), sweep = span(t, 1.6, 4.4);
  for (const key of ['boreal', 'console']) if (!skies.some((s) => s.key === key)) skies.push({ key, w: 0, to: 0 });
  const main = cfg.sky === 'cloth' || cfg.sky === 'console' ? 'boreal' : cfg.sky;
  if (!skies.some((s) => s.key === main)) skies.push({ key: main, w: 0, to: 0 });
  for (const s of skies) s.to = s.key === 'console' ? span(t, 0, 1.6) * (1 - span(t, 5.0, 6.8)) * 1.15 : s.key === main ? span(t, 5.1, 7.5) : 0;
  cur.pitch = mix(-0.5, 0.16, lift); cur.yaw = mix(0.5, 0, span(t, 4.2, 8.2)); vel.pitch = vel.yaw = 0;
  cur.dim = 1; cur.ox = mix(0, PLACES.menu.ox, out); cur.oy = PLACES.menu.oy; cur.dist = PLACES.menu.dist; cur.fa = out; cur.dust = out; cur.orbs = out; formA = formB = 0; morph = 1;
  if (!e.lifted && t > 5.15) { e.lifted = true; postMessage({ t: 'boot', at: 'word' }); }
  if (!e.lit && t > 5.9) { e.lit = true; postMessage({ t: 'boot', at: 'aurora' }); }
  if (t >= 8.6) { boot = null; postMessage({ t: 'boot', at: 'done' }); return null; }
  const z = mix(6.5, -9, fall) - 9 * span(t, 3.2, 6.4), y = mix(12.5, 3.1, fall) + 9 * lift, x = 1.9 * sin(t * 0.32 + 0.6) * (1 - lift);
  const ahead = mix(2.6, 8, fall), dy = mix(-11, -2.6, fall) + 5.6 * lift, roll = 0.30 * sin(t * 0.42) * (1 - lift) * (1 - fall * 0.5);
  if (out > 0.02) { // hand over to the menu's camera while nothing but the orbs is left
    const D = PLACES.menu.dist, w = out; return { t, fov: 0.62, eye: [0, 0.22 * w, D], at: [0, 0, 0], up: [0, 1, 0], race: 0, orbs: w, count: 7, field: 0, dim: 1, stars: 1 };
  }
  return { t, fov: mix(0.95, 0.80, fall), eye: [x, y, z], at: [x * 0.5 + sweep * 0.4, y + dy, z - ahead], up: [sin(roll), cos(roll), 0], race: 1 + span(t, 4.3, 6.2), orbs: span(t, 1.9, 2.6) * (1 - span(t, 6.2, 7.2)), count: 4, field: span(t, 0.5, 1.8) * (1 - span(t, 5.2, 6.6)), dim: span(t, 0, 1.2), stars: span(t, 5.6, 7) };
}

// ------------------------------------------------------------------------------------------------ keeping up

// Late frames lower the sky's own resolution first, then how often it is drawn, then the number of points.
const STEPS = [[4, 1, 5184], [5, 1, 5184], [6, 2, 5184], [8, 2, 3400], [10, 3, 2200]];
let step = 0, best = 16;
function setStep(n) { step = clamp(n, 0, STEPS.length - 1); [q, every, pts] = STEPS[step]; if (PLACES[place]?.form === 3 || formB === 3) pts = 5184; }
let secAt = 0, secN = 0;
function govern(gap) {
  secN++; const now = performance.now();
  if (now - secAt > 1000) { postMessage({ t: 'fps', fps: Math.round(secN * 1000 / (now - secAt)), step, w: W, h: H, q }); secAt = now; secN = 0; }
  if (cfg.quality !== 'auto' || boot) return;
  if (gap < 60) best = min(best * 1.0005, max(4, gap));
  const late = gap > max(best * 1.6, 1000 / (cfg.fps || 120) * 1.6) && gap < 200;
  slow = late ? slow + 1 : max(0, slow - 0.25); fine = late ? 0 : fine + 1;
  if (slow > 22 && step < STEPS.length - 1) { setStep(step + 1); slow = 0; fine = 0; best = 16; } else if (fine > 3600 && step > 0) { setStep(step - 1); fine = 0; }
}

const go = () => { if (on && !raf && !lost && gl) { last = performance.now(); raf = requestAnimationFrame(frame); } };

self.onmessage = (e) => {
  const m = e.data;
  switch (m.t) {
    case 'init':
      canvas = m.canvas; cssW = m.w; cssH = m.h; dpr = m.dpr; cfg = { ...cfg, ...m.cfg }; C = cfg.colors.map(lin);
      canvas.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); lost = true; cancelAnimationFrame(raf); raf = 0; });
      canvas.addEventListener('webglcontextrestored', () => { lost = false; if (start()) go(); });
      size(); if (start()) { if (cfg.quality !== 'auto') setStep({ high: 0, medium: 2, low: 4 }[cfg.quality] ?? 0); go(); postMessage({ t: 'ready' }); }
      break;
    case 'size': cssW = m.w; cssH = m.h; dpr = m.dpr; size(); break;
    case 'cfg':
      cfg = { ...cfg, ...m.cfg }; C = cfg.colors.map(lin); size();
      if (cfg.quality === 'auto') setStep(step); else setStep({ high: 0, medium: 2, low: 4 }[cfg.quality] ?? 0);
      break;
    case 'place': place = PLACES[m.name] ? m.name : 'menu'; if (m.now) { for (const k in PLACES[place]) if (k in cur) { cur[k] = PLACES[place][k]; vel[k] = 0; } cur.dust = cur.fa; } break;
    case 'form': formWant = m.n; break;
    case 'bare': bare = !!m.on; break;
    case 'boot': boot = { lifted: false, lit: false }; bootT = m.from || 0; skies.length = 0; T = 0; postMessage({ t: 'boot', at: 'start' }); go(); break;
    case 'skip': if (boot) bootT = max(bootT, 7.35); break;
    case 'stopBoot': if (boot) { boot = null; postMessage({ t: 'boot', at: 'done' }); } break;
    case 'hours': if (m.list && m.list.length) hours = Array.from({ length: 24 }, (_, i) => clamp(m.list[i] ?? 0.06 + 0.12 * hash(i * 31), 0.03, 1)); break;
    case 'pointer': pointer.x = m.x; pointer.y = m.y; break;
    case 'level': levelTo = m.v; break;
    case 'run': on = m.on; if (on) go(); else { cancelAnimationFrame(raf); raf = 0; } break;
    case 'free': on = false; cancelAnimationFrame(raf); raf = 0; gl && gl.getExtension('WEBGL_lose_context')?.loseContext(); break;
    default:
  }
};
