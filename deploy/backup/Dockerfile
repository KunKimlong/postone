# pg_dump must have the same version as the database, so this starts from the same image.
FROM postgres:18.7
RUN apt-get update \
  && apt-get install -y --no-install-recommends age ca-certificates curl rclone \
  && rm -rf /var/lib/apt/lists/*
COPY common.sh backup.sh nightly.sh restore.sh /usr/local/bin/
RUN chmod 755 /usr/local/bin/*.sh
USER postgres
ENTRYPOINT []
CMD ["nightly.sh"]
