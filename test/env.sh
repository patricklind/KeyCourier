H=$(mktemp -d /tmp/hXXXX); G="$H/Library/Group Containers"; mkdir -p "$G/2BUA8C4S2C.com.1password/t" "$G/group.strongbox.mac.mcguill" $H/.ssh $H/srv/.ssh $H/kp; chmod 700 $H/.ssh
printf 'ServerAliveInterval 30\n' > $H/.ssh/config; printf 'ssh-rsa OLD x' > $H/srv/.ssh/authorized_keys; PIDS=""
mk(){ P=$(ssh-agent -a "$1" | sed -n 's/.*SSH_AGENT_PID=\([0-9]*\).*/\1/p'); PIDS="$PIDS $P"; for i in $(seq $2); do ssh-keygen -q -t ed25519 -N "" -C "$3 $i" -f $H/k; SSH_AUTH_SOCK="$1" ssh-add -q $H/k; rm $H/k $H/k.pub; done; }
mk "$G/2BUA8C4S2C.com.1password/t/agent.sock" 8 "Server kéy"; mk $H/.bitwarden-ssh-agent.sock 1 "Bitwarden key"; mk $H/.ssh/proton-pass-agent.sock 1 "Proton key"
mk "$G/group.strongbox.mac.mcguill/agent.sock" 1 "Strongbox key"; mk $H/kp/keeper.sock 1 "Keeper key"; mk $H/sys.sock 1 "Mac key"; mk $H/custom.sock 1 "Custom key"
echo 'export SSH_AUTH_SOCK=$HOME/kp/keeper.sock' > $H/.zshrc; export SSH_AUTH_SOCK=$H/sys.sock; rm -rf /tmp/sshtil-*; mkdir -p $HOME/.ssh
