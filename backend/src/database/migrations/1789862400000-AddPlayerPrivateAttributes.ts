import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPlayerPrivateAttributes1789862400000 implements MigrationInterface {
  name = 'AddPlayerPrivateAttributes1789862400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "players_velocidad_enum" AS ENUM ('BAJA', 'MEDIA', 'ALTA')`,
    );
    await queryRunner.query(
      `CREATE TYPE "players_posicion_enum" AS ENUM ('ARQUERO', 'DEFENSIVO', 'OFENSIVO')`,
    );
    await queryRunner.query(
      `ALTER TABLE "players" ADD "velocidad" "players_velocidad_enum"`,
    );
    await queryRunner.query(
      `ALTER TABLE "players" ADD "posicion" "players_posicion_enum"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "players" DROP COLUMN "posicion"`);
    await queryRunner.query(`ALTER TABLE "players" DROP COLUMN "velocidad"`);
    await queryRunner.query(`DROP TYPE "players_posicion_enum"`);
    await queryRunner.query(`DROP TYPE "players_velocidad_enum"`);
  }
}
