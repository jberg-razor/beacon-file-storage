alias ll='ls -lah'
alias gitprune="git fetch -p && git branch -vv | awk '/: gone] / {print \$1}' | xargs -r git branch -D"
source <(npm completion)

# psql into the local Drive database (task infra:start).
alias drive-psql='psql postgres://beaconai:beaconai@localhost:5433/drive'
