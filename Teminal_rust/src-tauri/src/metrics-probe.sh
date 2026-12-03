LC_ALL=C; export LC_ALL
printf '__CPU1__\n'
head -n 1 /proc/stat
sleep 0.2
printf '__CPU2__\n'
head -n 1 /proc/stat
printf '__UPTIME__\n'
cat /proc/uptime
printf '__LOAD__\n'
cat /proc/loadavg
printf '__MEM__\n'
grep -E '^(MemTotal|MemAvailable):' /proc/meminfo
printf '__DISK__\n'
df -Pk /
