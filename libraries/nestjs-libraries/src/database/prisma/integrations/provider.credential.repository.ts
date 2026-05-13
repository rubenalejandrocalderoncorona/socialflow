import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { Injectable } from '@nestjs/common';

@Injectable()
export class ProviderCredentialRepository {
  constructor(
    private _providerCredential: PrismaRepository<'providerCredential'>
  ) {}

  upsert(
    orgId: string,
    provider: string,
    clientId: string,
    clientSecret: string
  ) {
    return this._providerCredential.model.providerCredential.upsert({
      where: {
        organizationId_providerIdentifier: {
          organizationId: orgId,
          providerIdentifier: provider,
        },
      },
      create: {
        organizationId: orgId,
        providerIdentifier: provider,
        clientId,
        clientSecret,
      },
      update: { clientId, clientSecret },
    });
  }

  findByOrgAndProvider(orgId: string, provider: string) {
    return this._providerCredential.model.providerCredential.findUnique({
      where: {
        organizationId_providerIdentifier: {
          organizationId: orgId,
          providerIdentifier: provider,
        },
      },
    });
  }

  findAllForOrg(orgId: string) {
    return this._providerCredential.model.providerCredential.findMany({
      where: { organizationId: orgId },
    });
  }
}
