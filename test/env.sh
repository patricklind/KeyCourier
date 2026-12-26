H=$(mktemp -d /tmp/hXXXX); G="$H/Library/Group Containers"; mkdir -p "$G/2BUA8C4S2C.com.1password/t" "$G/group.strongbox.mac.mcguill" $H/.ssh $H/srv/.ssh $H/kp; chmod 700 $H/.ssh
printf 'ServerAliveInterval 30\n' > $H/.ssh/config; printf 'ssh-rsa OLD x' > $H/srv/.ssh/authorized_keys; PIDS=""
mk(){ P=$(ssh-agent -a "$1" | sed -n 's/.*SSH_AGENT_PID=\([0-9]*\).*/\1/p'); PIDS="$PIDS $P"; for i in $(seq $2); do ssh-keygen -q -t ed25519 -N "" -C "$3 $i" -f $H/k; SSH_AUTH_SOCK="$1" ssh-add -q $H/k; rm $H/k $H/k.pub; done; }
mk "$G/2BUA8C4S2C.com.1password/t/agent.sock" 8 "Server nøgle"; mk $H/.bitwarden-ssh-agent.sock 1 "Bitwarden nøgle"; mk $H/.ssh/proton-pass-agent.sock 1 "Proton nøgle"
mk "$G/group.strongbox.mac.mcguill/agent.sock" 1 "Strongbox nøgle"; mk $H/kp/keeper.sock 1 "Keeper nøgle"; mk $H/sys.sock 1 "Mac nøgle"; mk $H/custom.sock 1 "Egen nøgle"
echo 'export SSH_AUTH_SOCK=$HOME/kp/keeper.sock' > $H/.zshrc; export SSH_AUTH_SOCK=$H/sys.sock; rm -rf /tmp/sshtil-*; mkdir -p $HOME/.ssh
