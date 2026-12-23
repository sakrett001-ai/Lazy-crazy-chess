#version 330
uniform mat4 vp,bones[32];
in vec3 pt,norm,color;
in vec2 texCoord;out vec2 tex;
in vec4 joint,wt;
out vec3 P,N,C;
void main(){
 mat4 m=bones[int(joint.x)]*wt.x+bones[int(joint.y)]*wt.y+bones[int(joint.z)]*wt.z+bones[int(joint.w)]*wt.w;
 P=(m*vec4(pt,1.)).xyz; N=mat3(m)*norm; C=color;tex=texCoord; gl_Position=vp*vec4(P,1);
}
