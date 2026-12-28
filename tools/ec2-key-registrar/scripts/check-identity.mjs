// Run on EC2 before restarting the service: confirms the instance can assume every configured role.
// Reads the X1_*_ROLE_ARN settings of the service; without them it checks the instance's own account.
// Prints pass/fail only (no ARNs or credentials). Creates, changes and signs nothing.
import {STSClient,GetCallerIdentityCommand} from '@aws-sdk/client-sts';
import {fromTemporaryCredentials,fromInstanceMetadata} from '@aws-sdk/credential-providers';
import {kmsTarget,checkIdentity,SESSION_NAME,REGION} from '../src/kms.js';
const {X1_REGISTRAR_ROLE_ARN,X1_LIFECYCLE_ROLE_ARN,X1_SIGNER_ROLE_ARN,X1_LEGACY_LIFECYCLE_ROLE_ARN}=process.env;
const master=fromInstanceMetadata({timeout:2000,maxRetries:1});
const own=async name=>`arn:aws:iam::${(await new STSClient({region:REGION,credentials:master}).send(new GetCallerIdentityCommand({}))).Account}:role/${name}`;
const target=kmsTarget({
 registrarRoleArn:X1_REGISTRAR_ROLE_ARN??await own('x1-ec2-key-registrar'),
 lifecycleRoleArn:X1_LIFECYCLE_ROLE_ARN??await own('x1-ec2-key-lifecycle'),
 signerRoleArn:X1_SIGNER_ROLE_ARN,legacyLifecycleRoleArn:X1_LEGACY_LIFECYCLE_ROLE_ARN,
});
let ok=true;
for(const [label,role] of [['x1-ec2-key-registrar',target.registrar],['x1-ec2-key-lifecycle',target.lifecycle],['x1-ec2-key-lifecycle (legacy account)',target.legacyLifecycle]]){
 if(!role)continue;
 try{
  const credentials=fromTemporaryCredentials({masterCredentials:master,params:{RoleArn:role.arn,RoleSessionName:SESSION_NAME,DurationSeconds:900},clientConfig:{region:REGION}});
  checkIdentity(await new STSClient({region:REGION,credentials}).send(new GetCallerIdentityCommand({})),role);console.log(`${label}: pass`);
 }catch(error){ok=false;console.log(`${label}: FAIL (${error?.name??'error'})`);}
}
process.exit(ok?0:1);
