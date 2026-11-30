# Running the platform on an Azure VM

Used for: an `Standard_B2as_v2` (2 vCPU, 8 GB) Ubuntu 24.04 VM in Central India, 128 GB standard SSD, one static
public IP. About 51 US dollars a month while running.

## Create

```bash
az group create -n changeguard-rg -l centralindia
az vm create -g changeguard-rg -n changeguard-vm --image Ubuntu2404 --size Standard_B2as_v2 --admin-username azureuser \
  --generate-ssh-keys --os-disk-size-gb 128 --storage-sku StandardSSD_LRS --public-ip-sku Standard \
  --public-ip-address-allocation static --nsg-rule NONE
```

**Access control.** The services have no sign-in, so the network rule is the protection: open the ports to your own
address only.

```bash
az network nsg rule create -g changeguard-rg --nsg-name changeguard-vmNSG -n allow-my-address --priority 100 \
  --access Allow --protocol Tcp --direction Inbound --source-address-prefixes <your-address>/32 \
  --destination-port-ranges 22 80 5173 8100 8200 8300 8400 8500 16686 3005 9095
```

When your address changes, update it:

```bash
az network nsg rule update -g changeguard-rg --nsg-name changeguard-vmNSG -n allow-my-address --source-address-prefixes <new-address>/32
```

## Install and start

1. On the VM: `bash setup-vm.sh`, then log in again.
2. Copy this repository to `~/app`.
3. Create `~/app/platform/.env` (`GITHUB_TOKEN`, `CORS_ORIGINS=http://<vm-address>:5173`) and
   `~/app/llm-router/.env` (`DEEPSEEK_API_KEY`, `LLM_PROVIDER=deepseek`, optional `LANGFUSE_*`). Never commit them.
4. `bash ~/app/deploy/azure/up.sh` (builds one image at a time; the first run takes a while).
The site is served over https by Caddy, so the VM needs a name (certificates are not issued for bare addresses): set
   `SITE_HOST=<label>.<region>.cloudapp.azure.com` and `SITE_IP=<vm-address>` in `platform/.env`, and allow ports 80 and 443.

5. Free name: `az network public-ip update -g changeguard-rg -n changeguard-vmPublicIP --dns-name <label>`, and add
   `http://<label>.<region>.cloudapp.azure.com` to `CORS_ORIGINS`.
6. Open the site (port 80), add the repository in Code Workspace and make it active.

## Differences from the laptop

No local models (DeepSeek only), indexing on the processor, no Discord bot (one token can only run in one place),
and plain http.

## Stop paying

```bash
az vm deallocate -g changeguard-rg -n changeguard-vm   # stops the machine charge; disk and address still cost about 15 dollars a month
az vm start -g changeguard-rg -n changeguard-vm
az group delete -n changeguard-rg                      # deletes everything and ends all charges
```
